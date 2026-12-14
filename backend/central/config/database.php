<?php
return [
    'default' => env('CENTRAL_DB_CONNECTION', 'mysql'),
    'connections' => [
        'mysql' => ['driver'=>'mysql','host'=>env('CENTRAL_DB_HOST','127.0.0.1'),'port'=>env('CENTRAL_DB_PORT','3306'),'database'=>env('CENTRAL_DB_DATABASE',''),'username'=>env('CENTRAL_DB_USERNAME',''),'password'=>env('CENTRAL_DB_PASSWORD',''),'unix_socket'=>env('CENTRAL_DB_SOCKET',''),'charset'=>'utf8mb4','collation'=>'utf8mb4_unicode_ci','prefix'=>'','strict'=>true,'engine'=>null],
        'sqlite' => ['driver'=>'sqlite','database'=>env('CENTRAL_DB_DATABASE',':memory:'),'prefix'=>'','foreign_key_constraints'=>true],
    ],
    'migrations'=>['table'=>'migrations','update_date_on_publish'=>true],
];
