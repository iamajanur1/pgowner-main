<?php
return ['name'=>env('APP_NAME','PG Manager'),'env'=>env('APP_ENV','production'),'debug'=>(bool)env('APP_DEBUG',false),'url'=>env('APP_URL','http://localhost'),'timezone'=>env('APP_TIMEZONE','Asia/Kolkata'),'locale'=>'en','fallback_locale'=>'en','faker_locale'=>'en_IN','cipher'=>'AES-256-CBC','key'=>env('APP_KEY'),'previous_keys'=>[],'maintenance'=>['driver'=>'file','store'=>'database']];
