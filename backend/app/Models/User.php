<?php
namespace App\Models;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Laravel\Sanctum\HasApiTokens;
class User extends Authenticatable {
 use HasApiTokens;
 protected $fillable=['name','email','phone','password','role','building_id','active','must_change_pin'];
 protected $hidden=['password','remember_token'];
 protected function casts(): array {return ['active'=>'boolean','must_change_pin'=>'boolean'];}
}
