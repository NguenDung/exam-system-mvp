package models

import (
	"embed"
	"fmt"
	"sort"
	"strings"
	"time"

	"gorm.io/gorm"
)

//go:embed migrations/*.sql
var embeddedMigrationsFS embed.FS

type migrationFile struct {
	Version string
	Name    string
	SQL     string
}

func loadUpMigrations() ([]migrationFile, error) {
	entries, err := embeddedMigrationsFS.ReadDir("migrations")
	if err != nil {
		return nil, fmt.Errorf("read embedded migrations dir: %w", err)
	}
	files := make([]migrationFile, 0, len(entries))
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".up.sql") {
			continue
		}
		raw, err := embeddedMigrationsFS.ReadFile("migrations/" + entry.Name())
		if err != nil {
			return nil, fmt.Errorf("read migration %s: %w", entry.Name(), err)
		}
		base := strings.TrimSuffix(entry.Name(), ".up.sql")
		version, name, found := strings.Cut(base, "_")
		if !found {
			version = base
			name = base
		}
		files = append(files, migrationFile{
			Version: version,
			Name:    name,
			SQL:     string(raw),
		})
	}
	sort.Slice(files, func(i, j int) bool {
		return files[i].Version < files[j].Version
	})
	return files, nil
}

// RunVersionedMigrations executes pending embedded *.up.sql migrations in lexical version order
// and records each applied migration atomically in the schema_migrations ledger.
func RunVersionedMigrations(db *gorm.DB) error {
	if err := db.AutoMigrate(&SchemaMigration{}); err != nil {
		return fmt.Errorf("ensure schema_migrations table: %w", err)
	}

	migrations, err := loadUpMigrations()
	if err != nil {
		return err
	}

	var applied []SchemaMigration
	if err := db.Find(&applied).Error; err != nil {
		return fmt.Errorf("list applied schema_migrations: %w", err)
	}
	appliedSet := make(map[string]struct{}, len(applied))
	for _, m := range applied {
		appliedSet[m.Version] = struct{}{}
	}

	for _, mf := range migrations {
		if _, ok := appliedSet[mf.Version]; ok {
			continue
		}
		err := db.Transaction(func(tx *gorm.DB) error {
			for _, stmt := range splitSQLStatements(mf.SQL) {
				if err := tx.Exec(stmt).Error; err != nil {
					return fmt.Errorf("exec migration %s_%s (%s): %w", mf.Version, mf.Name, stmt, err)
				}
			}
			return tx.Create(&SchemaMigration{
				Version:   mf.Version,
				Name:      mf.Name,
				AppliedAt: time.Now(),
			}).Error
		})
		if err != nil {
			return err
		}
	}
	return nil
}

// ListAppliedMigrations returns all recorded schema migrations ordered by version.
func ListAppliedMigrations(db *gorm.DB) ([]SchemaMigration, error) {
	var rows []SchemaMigration
	if err := db.Order("version ASC").Find(&rows).Error; err != nil {
		return nil, err
	}
	return rows, nil
}

func splitSQLStatements(sqlText string) []string {
	lines := strings.Split(sqlText, "\n")
	var cleaned strings.Builder
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if trimmed == "" || strings.HasPrefix(trimmed, "--") {
			continue
		}
		cleaned.WriteString(trimmed)
		cleaned.WriteByte('\n')
	}
	parts := strings.Split(cleaned.String(), ";")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if s := strings.TrimSpace(p); s != "" {
			out = append(out, s)
		}
	}
	return out
}
