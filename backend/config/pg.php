<?php

return [
    'backup_enabled' => (bool) env('PG_BACKUP_ENABLED', false),
    'backup_dump_binary' => env('PG_DUMP_BINARY', 'mysqldump'),
    'backup_tar_binary' => env('PG_TAR_BINARY', 'tar'),
    'demo_enabled' => (bool) env('PG_DEMO_ENABLED', false),
];
