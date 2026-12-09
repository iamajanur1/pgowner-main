<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\File;
use Symfony\Component\Process\Process;

class Backup extends Command
{
    protected $signature = 'pg:backup';
    protected $description = 'Back up MySQL and stored files to a private directory; retain 14 calendar days';

    public function handle(): int
    {
        if (config('database.default') !== 'mysql') {
            $this->error('This command requires MySQL or MariaDB.');
            return self::FAILURE;
        }
        $root = storage_path('backups');
        $name = now()->format('Y-m-d_His').'-'.bin2hex(random_bytes(3));
        $partial = $root.'/.partial-'.$name;
        $previousMask = umask(0077);
        try {
            File::ensureDirectoryExists($root, 0700);
            chmod($root, 0700);
            File::ensureDirectoryExists($partial, 0700);
            $database = config('database.connections.mysql');
            $binary = config('pg.backup_dump_binary');
            $args = [$binary, '--single-transaction', '--quick', '--no-tablespaces', '--skip-lock-tables',
                '--default-character-set=utf8mb4', '--user='.$database['username']];
            if (!empty($database['unix_socket'])) $args[] = '--socket='.$database['unix_socket'];
            else {
                $args[] = '--host='.$database['host'];
                $args[] = '--port='.$database['port'];
            }
            $args[] = '--result-file='.$partial.'/database.sql';
            $args[] = '--';
            $args[] = $database['database'];
            $dump = new Process($args, null, ['MYSQL_PWD' => (string) $database['password']]);
            $dump->setTimeout(900);
            $dump->mustRun();
            if (!is_file($partial.'/database.sql') || filesize($partial.'/database.sql') === 0) {
                throw new \RuntimeException('Database dump is empty.');
            }
            $tar = new Process([config('pg.backup_tar_binary'), '-czf', $partial.'/files.tar.gz', '-C', storage_path('app'), 'private', '-C', public_path(), 'branding']);
            File::ensureDirectoryExists(public_path('branding'), 0755);
            File::ensureDirectoryExists(storage_path('app/private'), 0700);
            $tar->setTimeout(900);
            $tar->mustRun();
            file_put_contents($partial.'/SHA256SUMS', hash_file('sha256', $partial.'/database.sql')."  database.sql\n".hash_file('sha256', $partial.'/files.tar.gz')."  files.tar.gz\n");
            foreach (File::files($partial) as $file) chmod($file->getPathname(), 0600);
            if (!rename($partial, $root.'/'.$name)) throw new \RuntimeException('Could not publish backup.');
            $cutoff = now()->subDays(13)->startOfDay()->getTimestamp();
            foreach (File::directories($root) as $directory) {
                if (preg_match('/^\d{4}-\d{2}-\d{2}_\d{6}-[a-f0-9]{6}$/D', basename($directory)) && filemtime($directory) < $cutoff) {
                    File::deleteDirectory($directory);
                }
            }
            $this->info('Backup created: '.$name);
            return self::SUCCESS;
        } catch (\Throwable $exception) {
            File::deleteDirectory($partial);
            // Do not log command arguments or database credentials.
            $this->error('Backup failed. Verify dump/tar binaries, permissions, disk space and database access.');
            return self::FAILURE;
        } finally {
            umask($previousMask);
        }
    }
}
