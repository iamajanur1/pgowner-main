<?php
namespace App\Http\Controllers;
use App\Services\ClientUpdates;
use Illuminate\Http\Request;
final class ClientUpdateController {
 private function owner(Request $r):void {abort_unless($r->user()?->role==='owner'&&!config('pg.public_demo'),403);}
 public function index(Request $r):array {$this->owner($r);return ClientUpdates::snapshot();}
 public function check(Request $r):array {$this->owner($r);ClientUpdates::refresh();return ClientUpdates::snapshot();}
 public function install(Request $r,int $id):array {$this->owner($r);ClientUpdates::queue($id);return ClientUpdates::snapshot();}
}
