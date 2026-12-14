<?php
namespace App\Models;
use Illuminate\Foundation\Auth\User as Authenticatable;

final class CentralAdmin extends Authenticatable
{
    protected $table = 'central_admins';
    protected $fillable = ['name', 'email', 'password'];
    protected $hidden = ['password', 'remember_token'];
}
