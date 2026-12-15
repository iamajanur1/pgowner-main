<?php
use App\Http\Controllers\ClientUpdateController as Updates;
use Illuminate\Support\Facades\Route;
Route::prefix('updates')->controller(Updates::class)->group(function(){
 Route::get('/','index'); Route::post('/check','check')->middleware('throttle:6,1'); Route::post('/install/{id}','install')->whereNumber('id')->middleware('throttle:6,1');
});
