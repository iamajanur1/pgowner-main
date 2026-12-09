<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Validator;

class CreateOwner extends Command
{
    protected $signature = 'pg:owner {email} {--name=Owner}';
    protected $description = 'Create an owner account interactively';

    public function handle(): int
    {
        $email = strtolower(trim($this->argument('email')));
        $password = $this->secret('Password (minimum 8 characters; 12 or more recommended)');
        $validator = Validator::make([
            'email' => $email,
            'password' => $password,
            'name' => $this->option('name'),
        ], [
            'email' => 'required|email|max:255|unique:users,email',
            'password' => 'required|string|min:8|max:72',
            'name' => 'required|string|max:120',
        ]);

        if ($validator->fails()) {
            foreach ($validator->errors()->all() as $error) {
                $this->error($error);
            }
            return self::FAILURE;
        }
        if (strlen($password) > 72 || $password !== $this->secret('Confirm password')) {
            $this->error('Passwords do not match or exceed 72 bytes.');
            return self::FAILURE;
        }

        User::create([
            'name' => $this->option('name'),
            'email' => $email,
            'password' => Hash::make($password),
            'role' => 'owner',
        ]);
        $this->info('Owner created.');
        return self::SUCCESS;
    }
}
