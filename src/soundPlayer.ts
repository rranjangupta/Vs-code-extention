import { exec, ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';

/**
 * Cross-platform sound player for VS Code extensions.
 * Uses native OS commands to play audio files (no native Node dependencies).
 */
export class SoundPlayer {
    private defaultSoundPath: string;
    private currentProcess: ChildProcess | null = null;
    private platform: string;

    constructor(defaultSoundPath: string) {
        this.defaultSoundPath = defaultSoundPath;
        this.platform = os.platform();
    }

    /**
     * Play an audio file at the specified volume.
     * @param soundPath Absolute path to the audio file (.mp3 or .wav)
     * @param volume Volume level (0.0 - 1.0)
     */
    play(soundPath?: string, volume: number = 1.0): void {
        const filePath = soundPath || this.defaultSoundPath;

        // Validate that the sound file exists
        if (!fs.existsSync(filePath)) {
            console.warn(`[Terminal Error Sound] Sound file not found: ${filePath}`);
            return;
        }

        // Kill any currently playing sound to prevent overlap
        this.stop();

        try {
            let command: string;

            switch (this.platform) {
                case 'darwin': // macOS
                    // afplay supports volume (0.0 - 1.0 maps to 0 - 255)
                    const macVolume = Math.round(volume * 255);
                    command = `afplay -v ${macVolume / 255} "${filePath}"`;
                    break;

                case 'win32': // Windows
                    // Use PowerShell to play audio
                    command = `powershell -NoProfile -Command "(New-Object Media.SoundPlayer '${filePath}').PlaySync()"`;
                    if (filePath.endsWith('.mp3')) {
                        // For MP3 files on Windows, use Windows Media Player COM object
                        const winVolume = Math.round(volume * 100);
                        command = `powershell -NoProfile -Command "$player = New-Object -ComObject WMPlayer.OCX; $player.settings.volume = ${winVolume}; $player.URL = '${filePath}'; Start-Sleep -Seconds 3"`;
                    }
                    break;

                case 'linux': // Linux
                    // Try common Linux audio players
                    if (filePath.endsWith('.mp3')) {
                        command = `mpg123 -q --gain ${Math.round(volume * 100)} "${filePath}" 2>/dev/null || ffplay -nodisp -autoexit -volume ${Math.round(volume * 100)} "${filePath}" 2>/dev/null || paplay "${filePath}" 2>/dev/null`;
                    } else {
                        command = `aplay "${filePath}" 2>/dev/null || paplay "${filePath}" 2>/dev/null || ffplay -nodisp -autoexit -volume ${Math.round(volume * 100)} "${filePath}" 2>/dev/null`;
                    }
                    break;

                default:
                    console.warn(`[Terminal Error Sound] Unsupported platform: ${this.platform}`);
                    return;
            }

            this.currentProcess = exec(command, (error) => {
                if (error && error.killed) {
                    // Process was intentionally killed, ignore
                    return;
                }
                if (error) {
                    console.warn(`[Terminal Error Sound] Failed to play sound: ${error.message}`);
                }
                this.currentProcess = null;
            });
        } catch (error) {
            console.error('[Terminal Error Sound] Error playing sound:', error);
        }
    }

    /**
     * Stop the currently playing sound.
     */
    stop(): void {
        if (this.currentProcess) {
            try {
                this.currentProcess.kill();
            } catch {
                // Ignore errors when killing process
            }
            this.currentProcess = null;
        }
    }

    /**
     * Dispose of resources.
     */
    dispose(): void {
        this.stop();
    }
}
