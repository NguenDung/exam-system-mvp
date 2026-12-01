package dto

type UpdateProfileRequest struct {
	FullName    *string `json:"full_name" binding:"omitempty,max=100"`
	AvatarURL   *string `json:"avatar_url" binding:"omitempty,avatar_url"`
	Bio         *string `json:"bio" binding:"omitempty,max=500"`
	Department  *string `json:"department" binding:"omitempty,max=100"`
	StudentCode *string `json:"student_code" binding:"omitempty,max=50"`
	Password    *string `json:"password" binding:"omitempty,optional_password"`
}

type DirectoryQuery struct {
	PaginationQuery
	Query      string `form:"q" binding:"omitempty,max=100"`
	Role       string `form:"role" binding:"omitempty,oneof=teacher student"`
	Department string `form:"department" binding:"omitempty,max=100"`
}

type UserDirectoryItem struct {
	ID          uint   `json:"id"`
	FullName    string `json:"full_name"`
	Email       string `json:"email"`
	Role        string `json:"role"`
	IsAdmin     bool   `json:"is_admin"`
	AvatarURL   string `json:"avatar_url"`
	Bio         string `json:"bio"`
	Department  string `json:"department"`
	StudentCode string `json:"student_code"`
}

type UpdateUserRoleRequest struct {
	Role string `json:"role" binding:"required,oneof=teacher student"`
}
