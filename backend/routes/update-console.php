<?php
use App\Services\ClientUpdates;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;
Artisan::command('pg:updates-run {--recover-only}', function(){
    try {ClientUpdates::worker((bool)$this->option('recover-only'));$this->info('Update worker finished.');return 0;}
    catch(\Throwable $e){$this->error('Update worker needs attention. Check the private recovery directory and application logs.');report($e);return 1;}
})->purpose('Process an approved update or recover an interrupted installation');
Schedule::command('pg:updates-run')->everyMinute()->evenInMaintenanceMode();
