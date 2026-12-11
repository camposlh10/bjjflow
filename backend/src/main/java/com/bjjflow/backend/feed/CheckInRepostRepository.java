package com.bjjflow.backend.feed;

import java.time.Instant;
import java.util.Collection;
import java.util.List;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CheckInRepostRepository extends JpaRepository<CheckInRepost, Long> {

    boolean existsByCheckInIdAndUserId(Long checkInId, Long userId);

    long countByCheckInId(Long checkInId);

    void deleteByCheckInIdAndUserId(Long checkInId, Long userId);

    List<CheckInRepost> findByCheckInIdOrderByIdDesc(Long checkInId, Pageable page);

    @Query("select r.checkInId, count(r) from CheckInRepost r where r.checkInId in :ids group by r.checkInId")
    List<Object[]> countByCheckInIds(@Param("ids") Collection<Long> ids);

    @Query("select r.checkInId from CheckInRepost r where r.userId = :userId and r.checkInId in :ids")
    List<Long> repostedCheckInIds(@Param("userId") Long userId, @Param("ids") Collection<Long> ids);

    /** Reposts by these people in (from, to], newest first: the reposts on one page of "Seguindo". */
    @Query("select r from CheckInRepost r where r.userId in :users and r.createdAt > :from and r.createdAt <= :to "
            + "order by r.createdAt desc")
    List<CheckInRepost> findByUsersBetween(@Param("users") Collection<Long> users, @Param("from") Instant from,
            @Param("to") Instant to, Pageable page);
}
