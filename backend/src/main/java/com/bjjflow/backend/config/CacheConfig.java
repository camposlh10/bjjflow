package com.bjjflow.backend.config;

import java.time.Duration;
import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.cache.autoconfigure.RedisCacheManagerBuilderCustomizer;
import org.springframework.cache.Cache;
import org.springframework.cache.annotation.CachingConfigurer;
import org.springframework.cache.annotation.EnableCaching;
import org.springframework.cache.interceptor.CacheErrorHandler;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.cache.RedisCacheConfiguration;
import org.springframework.data.redis.serializer.RedisSerializationContext.SerializationPair;
import org.springframework.data.redis.serializer.RedisSerializer;

import com.bjjflow.backend.checkins.CheckInDtos.StatsResponse;
import com.bjjflow.backend.compete.CompeteDtos.RankingDto;
import com.bjjflow.backend.gyms.GymDtos;
import com.bjjflow.backend.techniques.TechniqueDtos.CategoryDto;

import tools.jackson.databind.JavaType;
import tools.jackson.databind.json.JsonMapper;

/**
 * Cache for the heaviest reads the app makes on every launch.
 *
 * <p>With {@code APP_CACHE_TYPE=redis} and {@code REDIS_URL} set (production),
 * entries live in Redis, shared by every server instance and kept across
 * deploys. Without them the cache is off ({@code none}) and every call reads
 * the database, as before. Writes clear the affected entries; each cache also
 * has a lifetime, so nothing can stay wrong for longer than that.
 *
 * <p>Redis being down never fails a request: errors are logged and the call
 * goes to the database (see {@link #errorHandler()}).
 */
@Configuration
@EnableCaching
public class CacheConfig implements CachingConfigurer {

    /** A user's numbers on Início and Progresso; cleared on every check-in change. */
    public static final String STATS = "stats";
    /** Compete ranking per user and scope; short-lived, it moves with everyone's results. */
    public static final String COMPETE_RANKING = "competeRanking";
    /** Gym attendance leaderboard per user; short-lived for the same reason. */
    public static final String GYM_RANKING = "gymRanking";
    /** Technique library categories with counts; changes only with the catalogue. */
    public static final String TECHNIQUE_CATEGORIES = "techniqueCategories";

    /** Key for today's stats of a user, shared by @Cacheable and @CacheEvict. */
    public static final String STATS_KEY = "#userId + ':' + T(java.time.LocalDate).now()";

    private static final Logger log = LoggerFactory.getLogger(CacheConfig.class);

    @Bean
    RedisCacheManagerBuilderCustomizer bjjFlowCaches(JsonMapper json) {
        return builder -> builder
                // Clear entries only once the write's transaction commits, so a
                // read racing the write can't put the old value back.
                .transactionAware()
                .withCacheConfiguration(STATS,
                        typed(json, json.constructType(StatsResponse.class), Duration.ofMinutes(10)))
                .withCacheConfiguration(COMPETE_RANKING,
                        typed(json, json.constructType(RankingDto.class), Duration.ofSeconds(60)))
                .withCacheConfiguration(GYM_RANKING,
                        typed(json, json.getTypeFactory().constructCollectionType(List.class, GymDtos.RankingEntryDto.class),
                                Duration.ofSeconds(60)))
                .withCacheConfiguration(TECHNIQUE_CATEGORIES,
                        typed(json, json.getTypeFactory().constructCollectionType(List.class, CategoryDto.class),
                                Duration.ofHours(1)));
    }

    private static RedisCacheConfiguration typed(JsonMapper json, JavaType type, Duration ttl) {
        return RedisCacheConfiguration.defaultCacheConfig()
                .entryTtl(ttl)
                .disableCachingNullValues()
                .prefixCacheNameWith("bjjflow:")
                .serializeValuesWith(SerializationPair.fromSerializer(new TypedJson<>(json, type)));
    }

    /** Stores a value as plain JSON and reads it back as its exact type (records included). */
    static final class TypedJson<T> implements RedisSerializer<T> {
        private final JsonMapper json;
        private final JavaType type;

        TypedJson(JsonMapper json, JavaType type) {
            this.json = json;
            this.type = type;
        }

        @Override
        public byte[] serialize(T value) {
            return value == null ? null : json.writeValueAsBytes(value);
        }

        @Override
        public T deserialize(byte[] bytes) {
            return bytes == null ? null : json.readValue(bytes, type);
        }
    }

    @Override
    public CacheErrorHandler errorHandler() {
        return new CacheErrorHandler() {
            @Override
            public void handleCacheGetError(RuntimeException e, Cache cache, Object key) {
                log.warn("Cache read failed ({} {}), reading the database: {}", cache.getName(), key, e.toString());
            }

            @Override
            public void handleCachePutError(RuntimeException e, Cache cache, Object key, Object value) {
                log.warn("Cache write failed ({} {}): {}", cache.getName(), key, e.toString());
            }

            @Override
            public void handleCacheEvictError(RuntimeException e, Cache cache, Object key) {
                log.warn("Cache clear failed ({} {}), entry expires on its own: {}", cache.getName(), key, e.toString());
            }

            @Override
            public void handleCacheClearError(RuntimeException e, Cache cache) {
                log.warn("Cache clear failed ({}): {}", cache.getName(), e.toString());
            }
        };
    }
}
