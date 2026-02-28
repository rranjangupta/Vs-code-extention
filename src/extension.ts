import * as vscode from 'vscode';
import * as path from 'path';
import { SoundPlayer } from './soundPlayer';

let soundPlayer: SoundPlayer;
let lastSoundTime = 0;

// Map of built-in sound names to their filenames
const BUILT_IN_SOUNDS: Record<string, { file: string; label: string; emoji: string }> = {
    'faaah': { file: 'error-sound.mp3', label: 'Faaah', emoji: '🔊' },
    'bruh': { file: 'bruh.mp3', label: 'Bruh', emoji: '😐' },
    'gunshot': { file: 'gunshot.mp3', label: 'Gunshot', emoji: '🔫' },
    'eh-eh-ehhhh': { file: 'eh-eh-ehhhh.mp3', label: 'Eh? Eh? Ehhhh?', emoji: '🤔' },
    'asian-huh': { file: 'asian-huh.mp3', label: 'Asian Huh?', emoji: '😮' },
    'abhi-maza-ayagga': { file: 'abhi-maza-ayagga.mp3', label: 'Abhi Maza Ayagga', emoji: '🎬' },
    'spongebob-fail': { file: 'spongebob-fail.mp3', label: 'SpongeBob Fail', emoji: '🧽' },
    'meri-jung-emotional': { file: 'meri-jung-emotional.mp3', label: 'Meri Jung Emotional', emoji: '😢' },
    'fahhhhhhhhhhhhhh': { file: 'fahhhhhhhhhhhhhh.mp3', label: 'FAHHHHHHHHHHHHHH', emoji: '😱' },
    'chalo': { file: 'chalo.mp3', label: 'Chalo', emoji: '🚶' },
};

function getSoundPath(extensionPath: string): string {
    const config = vscode.workspace.getConfiguration('terminalErrorSound');
    const selectedSound = config.get<string>('selectedSound', 'faaah');

    if (selectedSound === 'custom') {
        const customPath = config.get<string>('customSoundPath', '');
        if (customPath && customPath.trim() !== '') {
            return customPath;
        }
        // Fallback to default if custom path is empty
        return path.join(extensionPath, 'media', 'error-sound.mp3');
    }

    const soundInfo = BUILT_IN_SOUNDS[selectedSound];
    if (soundInfo) {
        return path.join(extensionPath, 'media', soundInfo.file);
    }

    // Fallback to default
    return path.join(extensionPath, 'media', 'error-sound.mp3');
}

export function activate(context: vscode.ExtensionContext) {
    console.log('🔊 Terminal Error Sound extension is now active!');

    const defaultSoundPath = path.join(context.extensionPath, 'media', 'error-sound.mp3');
    soundPlayer = new SoundPlayer(defaultSoundPath);

    // Register toggle command
    const toggleCommand = vscode.commands.registerCommand('terminalErrorSound.toggle', () => {
        const config = vscode.workspace.getConfiguration('terminalErrorSound');
        const currentState = config.get<boolean>('enabled', true);
        config.update('enabled', !currentState, vscode.ConfigurationTarget.Global);
        const newState = !currentState ? 'ON' : 'OFF';
        vscode.window.showInformationMessage(`🔊 Terminal Error Sound: ${newState}`);
    });

    // Register play test sound command
    const testSoundCommand = vscode.commands.registerCommand('terminalErrorSound.playTestSound', () => {
        const config = vscode.workspace.getConfiguration('terminalErrorSound');
        const volume = config.get<number>('volume', 1.0);
        const soundPath = getSoundPath(context.extensionPath);

        soundPlayer.play(soundPath, volume);

        const selectedSound = config.get<string>('selectedSound', 'faaah');
        const soundInfo = BUILT_IN_SOUNDS[selectedSound];
        const soundName = soundInfo ? `${soundInfo.emoji} ${soundInfo.label}` : '🎵 Custom';
        vscode.window.showInformationMessage(`🔊 Playing: ${soundName}`);
    });

    // Register select sound command — interactive quick pick
    const selectSoundCommand = vscode.commands.registerCommand('terminalErrorSound.selectSound', async () => {
        const config = vscode.workspace.getConfiguration('terminalErrorSound');
        const currentSound = config.get<string>('selectedSound', 'faaah');

        const items: vscode.QuickPickItem[] = Object.entries(BUILT_IN_SOUNDS).map(([key, info]) => ({
            label: `${info.emoji} ${info.label}`,
            description: key === currentSound ? '✅ Currently selected' : '',
            detail: key,
        }));

        // Add custom option
        items.push({
            label: '🎵 Custom Sound',
            description: currentSound === 'custom' ? '✅ Currently selected' : '',
            detail: 'custom',
        });

        const selected = await vscode.window.showQuickPick(items, {
            placeHolder: '🎧 Choose your error sound...',
            title: 'Terminal Error Sound — Sound Selector',
        });

        if (selected && selected.detail) {
            await config.update('selectedSound', selected.detail, vscode.ConfigurationTarget.Global);

            // Play a preview of the selected sound
            const volume = config.get<number>('volume', 1.0);
            const newSoundPath = getSoundPath(context.extensionPath);
            soundPlayer.play(newSoundPath, volume);

            vscode.window.showInformationMessage(`🔊 Sound changed to: ${selected.label}`);
        }
    });

    // Listen for terminal shell execution end events (exit codes)
    const shellExecEndListener = vscode.window.onDidEndTerminalShellExecution((event) => {
        const config = vscode.workspace.getConfiguration('terminalErrorSound');

        if (!config.get<boolean>('enabled', true)) {
            return;
        }

        const exitCode = event.exitCode;

        // Only play sound for non-zero exit codes (command failed)
        if (exitCode !== undefined && exitCode !== 0) {
            const ignoredExitCodes = config.get<number[]>('ignoredExitCodes', [130]);
            if (ignoredExitCodes.includes(exitCode)) {
                return;
            }

            playErrorSound(context.extensionPath);
        }
    });

    // Listen for terminal shell execution start to read output streams for error detection
    const shellExecStartListener = vscode.window.onDidStartTerminalShellExecution((event) => {
        const config = vscode.workspace.getConfiguration('terminalErrorSound');

        if (!config.get<boolean>('enabled', true)) {
            return;
        }

        if (!config.get<boolean>('detectOutputErrors', true)) {
            return;
        }

        // Read the execution stream for error patterns
        const stream = event.execution.read();
        readStreamForErrors(stream, context.extensionPath);
    });

    context.subscriptions.push(
        toggleCommand,
        testSoundCommand,
        selectSoundCommand,
        shellExecEndListener,
        shellExecStartListener
    );
}

async function readStreamForErrors(
    stream: AsyncIterable<string>,
    extensionPath: string
) {
    const config = vscode.workspace.getConfiguration('terminalErrorSound');
    const errorPatterns = config.get<string[]>('errorPatterns', [
        'Error:',
        'TypeError',
        'ReferenceError',
        'SyntaxError',
        'FATAL',
        'FAILED',
        'panic:',
        'Traceback',
        'Exception',
        'ENOENT',
        'EACCES',
        'ERR!',
        'error\\[',
        'error:',
        'fatal:'
    ]);

    try {
        for await (const data of stream) {
            // Re-read config in case it changed mid-stream
            const currentConfig = vscode.workspace.getConfiguration('terminalErrorSound');

            if (!currentConfig.get<boolean>('enabled', true)) {
                continue;
            }

            if (!currentConfig.get<boolean>('detectOutputErrors', true)) {
                continue;
            }

            // Check if any error pattern matches the terminal output
            const hasError = errorPatterns.some((pattern) => {
                try {
                    const regex = new RegExp(pattern, 'i');
                    return regex.test(data);
                } catch {
                    return data.toLowerCase().includes(pattern.toLowerCase());
                }
            });

            if (hasError) {
                playErrorSound(extensionPath);
            }
        }
    } catch {
        // Stream ended or errored, ignore
    }
}

function playErrorSound(extensionPath: string) {
    const config = vscode.workspace.getConfiguration('terminalErrorSound');
    const debounceInterval = config.get<number>('debounceInterval', 2000);
    const now = Date.now();

    // Debounce: prevent sound spam
    if (now - lastSoundTime < debounceInterval) {
        return;
    }
    lastSoundTime = now;

    const volume = config.get<number>('volume', 1.0);
    const soundPath = getSoundPath(extensionPath);

    soundPlayer.play(soundPath, volume);
}

export function deactivate() {
    if (soundPlayer) {
        soundPlayer.dispose();
    }
}
