<?php
use App\Http\Controllers\SoftwareSupportController;
use Illuminate\Support\Facades\Route;
Route::prefix('support')->controller(SoftwareSupportController::class)->group(function(){
    Route::get('/summary','summary');Route::get('/tickets','tickets');Route::post('/tickets','create')->middleware('throttle:10,1');
    Route::get('/tickets/{uuid}','detail')->whereUuid('uuid');Route::post('/tickets/{uuid}/reply','reply')->whereUuid('uuid')->middleware('throttle:20,1');Route::post('/tickets/{uuid}/read','read')->whereUuid('uuid');
    Route::get('/announcements','announcements');Route::post('/announcements/{id}/read','readAnnouncement')->whereNumber('id');Route::post('/sync','sync')->middleware('throttle:12,1');
});
