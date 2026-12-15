<?php
namespace App\Console\Commands;
use App\Services\BusinessLifecycle;
use Illuminate\Console\Command;
final class ResumeBusinesses extends Command {
 protected $signature='pg:resume-businesses';
 protected $description='Reactivate businesses whose scheduled pause has ended';
 public function handle():int {$this->info(BusinessLifecycle::resumeDue().' businesses reactivated.');return self::SUCCESS;}
}
