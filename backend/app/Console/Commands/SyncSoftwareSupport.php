<?php
namespace App\Console\Commands;
use App\Services\SoftwareSupport;
use Illuminate\Console\Command;
final class SyncSoftwareSupport extends Command {
    protected $signature='pg:support-sync';protected $description='Send queued support messages and receive support updates and installation heartbeat';
    public function handle(SoftwareSupport $support): int {if(!SoftwareSupport::enabled()){ $this->info('Support is disabled or unconfigured.');return self::SUCCESS; }$r=$support->sync();$this->line($r['message']);return $r['ok']?self::SUCCESS:self::FAILURE;}
}
