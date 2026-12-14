-- locks
SELECT t.PROCESSLIST_ID AS connection_id, l.OBJECT_NAME, l.INDEX_NAME,
       l.LOCK_TYPE, l.LOCK_MODE, l.LOCK_STATUS, l.LOCK_DATA
FROM performance_schema.data_locks l
JOIN performance_schema.threads t ON t.THREAD_ID = l.THREAD_ID
WHERE l.OBJECT_SCHEMA = 'Lab02Transactions' AND l.OBJECT_NAME = 'Sale'
ORDER BY connection_id, l.LOCK_TYPE, l.INDEX_NAME, l.LOCK_DATA, l.LOCK_STATUS;

-- waits
SELECT waiting.PROCESSLIST_ID AS waiting_id,
       blocking.PROCESSLIST_ID AS blocking_id,
       req.INDEX_NAME, req.LOCK_MODE AS requested_mode,
       req.LOCK_DATA AS requested_key,
       held.LOCK_MODE AS held_mode, held.LOCK_DATA AS held_key
FROM performance_schema.data_lock_waits w
JOIN performance_schema.data_locks req
    ON req.ENGINE = w.ENGINE
   AND req.ENGINE_LOCK_ID = w.REQUESTING_ENGINE_LOCK_ID
JOIN performance_schema.data_locks held
    ON held.ENGINE = w.ENGINE
   AND held.ENGINE_LOCK_ID = w.BLOCKING_ENGINE_LOCK_ID
JOIN performance_schema.threads waiting
    ON waiting.THREAD_ID = req.THREAD_ID
JOIN performance_schema.threads blocking
    ON blocking.THREAD_ID = held.THREAD_ID
WHERE req.OBJECT_SCHEMA = 'Lab02Transactions' AND req.OBJECT_NAME = 'Sale'
ORDER BY waiting_id, blocking_id, req.LOCK_DATA;

-- deadlock
SHOW ENGINE INNODB STATUS;
