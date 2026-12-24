package middleware

import (
	"context"
	"fmt"
	"sync"
	"time"

	"github.com/redis/go-redis/v9"
)

var (
	redisRateLimitMu     sync.RWMutex
	redisRateLimitClient *redis.Client
)

// SetRedisRateLimitClient enables distributed sliding-window rate limiting backed by Redis.
// Passing nil restores pure in-memory limiting (used in unit tests or single-node dev).
func SetRedisRateLimitClient(rdb *redis.Client) {
	redisRateLimitMu.Lock()
	redisRateLimitClient = rdb
	redisRateLimitMu.Unlock()
}

var redisSlidingWindowScript = redis.NewScript(`
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window_ms = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]

redis.call('ZREMRANGEBYSCORE', key, '-inf', now - window_ms)
local count = redis.call('ZCARD', key)
if count >= limit then
  return 0
end
redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, window_ms + 1000)
return 1
`)

func allowViaRedis(key string, limit int, window time.Duration) (allowed bool, ok bool) {
	redisRateLimitMu.RLock()
	rdb := redisRateLimitClient
	redisRateLimitMu.RUnlock()
	if rdb == nil {
		return false, false
	}

	ctx, cancel := context.WithTimeout(context.Background(), 200*time.Millisecond)
	defer cancel()

	nowMs := time.Now().UnixMilli()
	member := fmt.Sprintf("%d-%d", nowMs, time.Now().UnixNano())
	res, err := redisSlidingWindowScript.Run(ctx, rdb, []string{"cuni:rl:" + key}, nowMs, window.Milliseconds(), limit, member).Int()
	if err != nil {
		return false, false
	}
	return res == 1, true
}
