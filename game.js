class BeatDetector {
    constructor(audioContext) {
        this.audioContext = audioContext;
    }
    
    async analyzeAudio(audioBuffer) {
        console.log('Starting beat detection...');
        
        const offlineContext = new OfflineAudioContext(
            audioBuffer.numberOfChannels,
            audioBuffer.length,
            audioBuffer.sampleRate
        );
        
        const source = offlineContext.createBufferSource();
        source.buffer = audioBuffer;
        
        const lowpass = offlineContext.createBiquadFilter();
        lowpass.type = 'lowpass';
        lowpass.frequency.value = 200;
        
        const highpass = offlineContext.createBiquadFilter();
        highpass.type = 'highpass';
        highpass.frequency.value = 40;
        
        const analyser = offlineContext.createAnalyser();
        analyser.fftSize = 256;
        
        source.connect(lowpass);
        lowpass.connect(highpass);
        highpass.connect(analyser);
        analyser.connect(offlineContext.destination);
        
        source.start(0);
        
        const renderedBuffer = await offlineContext.startRendering();
        
        const channelData = renderedBuffer.getChannelData(0);
        const beats = this.detectBeatsFromEnergy(channelData, audioBuffer.sampleRate);
        
        console.log(`Detected ${beats.length} beats`);
        
        return {
            beats: beats,
            duration: audioBuffer.duration * 1000
        };
    }
    
    detectBeatsFromEnergy(channelData, sampleRate) {
        const windowSize = Math.floor(sampleRate * 0.02);
        const hopSize = Math.floor(sampleRate * 0.01);
        
        const energies = [];
        
        for (let i = 0; i < channelData.length - windowSize; i += hopSize) {
            let energy = 0;
            for (let j = 0; j < windowSize; j++) {
                energy += Math.abs(channelData[i + j]);
            }
            energies.push(energy / windowSize);
        }
        
        const beats = [];
        const averageEnergy = energies.reduce((a, b) => a + b, 0) / energies.length;
        const threshold = averageEnergy * 1.5;
        
        let lastBeatTime = -1;
        const minBeatInterval = 0.3;
        
        for (let i = 0; i < energies.length; i++) {
            const time = (i * hopSize) / sampleRate;
            
            if (energies[i] > threshold) {
                if (lastBeatTime < 0 || time - lastBeatTime > minBeatInterval) {
                    let localMax = true;
                    for (let j = Math.max(0, i - 3); j < Math.min(energies.length, i + 4); j++) {
                        if (j !== i && energies[j] > energies[i]) {
                            localMax = false;
                            break;
                        }
                    }
                    
                    if (localMax) {
                        beats.push(time * 1000);
                        lastBeatTime = time;
                    }
                }
            }
        }
        
        if (beats.length < 10) {
            const duration = channelData.length / sampleRate;
            const bpm = 120;
            const beatInterval = 60 / bpm;
            
            beats.length = 0;
            for (let t = 0; t < duration; t += beatInterval) {
                if (t > 1) {
                    beats.push(t * 1000);
                }
            }
        }
        
        return beats;
    }
}

class MusicLibrary {
    constructor() {
        this.STORAGE_KEY = 'rhythm_game_music_library';
        this.musics = [];
        this.selectedMusicId = null;
        this.load();
    }
    
    load() {
        try {
            const saved = localStorage.getItem(this.STORAGE_KEY);
            if (saved) {
                this.musics = JSON.parse(saved);
            }
        } catch (e) {
            console.warn('Could not load music library:', e);
            this.musics = [];
        }
        
        this.addDefaultMusic();
    }
    
    addDefaultMusic() {
        const hasDefault = this.musics.some(m => m.id === 'default');
        if (!hasDefault) {
            this.musics.unshift({
                id: 'default',
                name: '默认节奏',
                duration: 60000,
                beats: null,
                isDefault: true,
                addedAt: Date.now()
            });
            this.selectedMusicId = 'default';
            this.save();
        } else if (!this.selectedMusicId) {
            this.selectedMusicId = 'default';
        }
    }
    
    save() {
        try {
            const toSave = this.musics.map(m => ({
                id: m.id,
                name: m.name,
                duration: m.duration,
                beats: m.beats,
                isDefault: m.isDefault || false,
                addedAt: m.addedAt
            }));
            localStorage.setItem(this.STORAGE_KEY, JSON.stringify(toSave));
        } catch (e) {
            console.warn('Could not save music library:', e);
        }
    }
    
    async addMusic(file, audioContext) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            
            reader.onload = async (e) => {
                try {
                    const arrayBuffer = e.target.result;
                    const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
                    
                    const detector = new BeatDetector(audioContext);
                    const analysis = await detector.analyzeAudio(audioBuffer);
                    
                    const music = {
                        id: 'music_' + Date.now(),
                        name: file.name.replace(/\.[^/.]+$/, ''),
                        duration: analysis.duration,
                        beats: analysis.beats,
                        isDefault: false,
                        addedAt: Date.now()
                    };
                    
                    this.musics.push(music);
                    this.selectedMusicId = music.id;
                    this.save();
                    
                    resolve(music);
                } catch (err) {
                    reject(err);
                }
            };
            
            reader.onerror = () => reject(new Error('Failed to read file'));
            reader.readAsArrayBuffer(file);
        });
    }
    
    removeMusic(id) {
        const index = this.musics.findIndex(m => m.id === id);
        if (index !== -1 && !this.musics[index].isDefault) {
            this.musics.splice(index, 1);
            
            if (this.selectedMusicId === id) {
                this.selectedMusicId = this.musics[0]?.id || null;
            }
            
            this.save();
            return true;
        }
        return false;
    }
    
    getSelectedMusic() {
        return this.musics.find(m => m.id === this.selectedMusicId);
    }
    
    selectMusic(id) {
        if (this.musics.some(m => m.id === id)) {
            this.selectedMusicId = id;
            return true;
        }
        return false;
    }
}

class GameConfig {
    constructor() {
        this.difficulty = 'normal';
        this.gameMode = 'single';
    }
    
    getDifficultySettings() {
        const settings = {
            easy: {
                name: '简单',
                maxSimultaneousDots: 1,
                beatDensity: 0.5,
                hitWindow: {
                    perfect: 80,
                    great: 150,
                    good: 250
                },
                requireOrder: false
            },
            normal: {
                name: '普通',
                maxSimultaneousDots: 2,
                beatDensity: 0.7,
                hitWindow: {
                    perfect: 50,
                    great: 100,
                    good: 200
                },
                requireOrder: false
            },
            hard: {
                name: '困难',
                maxSimultaneousDots: 4,
                beatDensity: 1.0,
                hitWindow: {
                    perfect: 40,
                    great: 80,
                    good: 150
                },
                requireOrder: true
            }
        };
        
        return settings[this.difficulty] || settings.normal;
    }
}

class BattleGame {
    constructor(game) {
        this.parentGame = game;
        this.players = {
            1: {
                score: 0,
                combo: 0,
                maxCombo: 0,
                perfectCount: 0,
                totalHits: 0,
                totalBeats: 0,
                dots: [],
                currentBeatIndex: 0,
                nextOrder: 1,
                gameArea: null,
                scoreElement: null,
                comboElement: null,
                accuracyElement: null,
                feedbackElement: null
            },
            2: {
                score: 0,
                combo: 0,
                maxCombo: 0,
                perfectCount: 0,
                totalHits: 0,
                totalBeats: 0,
                dots: [],
                currentBeatIndex: 0,
                nextOrder: 1,
                gameArea: null,
                scoreElement: null,
                comboElement: null,
                accuracyElement: null,
                feedbackElement: null
            }
        };
        
        this.dotPositions = [
            { x: 0.25, y: 0.35 },
            { x: 0.50, y: 0.25 },
            { x: 0.75, y: 0.35 },
            { x: 0.25, y: 0.60 },
            { x: 0.50, y: 0.50 },
            { x: 0.75, y: 0.60 },
            { x: 0.35, y: 0.75 },
            { x: 0.65, y: 0.75 }
        ];
        
        this.colors = ['blue', 'purple', 'orange', 'green'];
        this.beats = [];
        this.isPlaying = false;
        this.startTime = 0;
        this.gameDuration = 60000;
    }
    
    init() {
        this.players[1].gameArea = document.getElementById('p1-game-area');
        this.players[1].scoreElement = document.getElementById('p1-score');
        this.players[1].comboElement = document.getElementById('p1-combo');
        this.players[1].accuracyElement = document.getElementById('p1-accuracy');
        this.players[1].feedbackElement = document.getElementById('p1-feedback');
        
        this.players[2].gameArea = document.getElementById('p2-game-area');
        this.players[2].scoreElement = document.getElementById('p2-score');
        this.players[2].comboElement = document.getElementById('p2-combo');
        this.players[2].accuracyElement = document.getElementById('p2-accuracy');
        this.players[2].feedbackElement = document.getElementById('p2-feedback');
    }
    
    reset() {
        for (const playerId of [1, 2]) {
            const p = this.players[playerId];
            p.score = 0;
            p.combo = 0;
            p.maxCombo = 0;
            p.perfectCount = 0;
            p.totalHits = 0;
            p.totalBeats = 0;
            p.dots = [];
            p.currentBeatIndex = 0;
            p.nextOrder = 1;
            
            if (p.gameArea) {
                p.gameArea.innerHTML = '';
            }
            this.updatePlayerUI(playerId);
        }
        
        this.isPlaying = false;
    }
    
    generateBeats(music) {
        this.beats = [];
        
        if (music && music.beats && music.beats.length > 0) {
            this.gameDuration = music.duration;
            
            for (let i = 0; i < music.beats.length; i++) {
                const beat = music.beats[i];
                const position = this.dotPositions[Math.floor(Math.random() * this.dotPositions.length)];
                const color = this.colors[Math.floor(Math.random() * this.colors.length)];
                
                this.beats.push({
                    time: beat,
                    position: { ...position },
                    color: color,
                    id: `beat-${beat}-${Math.random().toString(36).substr(2, 9)}`,
                    order: null
                });
            }
        } else {
            this.gameDuration = 60000;
            const bpm = 120;
            const beatInterval = 60000 / bpm;
            
            for (let time = 1000; time < this.gameDuration - 2000; time += beatInterval) {
                if (Math.random() > 0.3) {
                    const position = this.dotPositions[Math.floor(Math.random() * this.dotPositions.length)];
                    const color = this.colors[Math.floor(Math.random() * this.colors.length)];
                    
                    this.beats.push({
                        time: time,
                        position: { ...position },
                        color: color,
                        id: `beat-${time}-${Math.random().toString(36).substr(2, 9)}`,
                        order: null
                    });
                }
            }
        }
        
        this.addOrderToBeats();
    }
    
    addOrderToBeats() {
        const settings = this.parentGame.config.getDifficultySettings();
        if (!settings.requireOrder) return;
        
        let order = 1;
        for (let i = 0; i < this.beats.length; i++) {
            this.beats[i].order = order++;
            if (order > settings.maxSimultaneousDots) {
                order = 1;
            }
        }
    }
    
    start() {
        this.init();
        this.reset();
        
        const music = this.parentGame.musicLibrary.getSelectedMusic();
        this.generateBeats(music);
        
        this.isPlaying = true;
        this.startTime = performance.now();
        this.gameLoop();
    }
    
    gameLoop() {
        if (!this.isPlaying) return;
        
        const currentTime = performance.now() - this.startTime;
        const adjustedTime = currentTime - this.parentGame.audioDelay;
        
        const progressBar = document.getElementById('battle-progress-bar');
        const progress = (currentTime / this.gameDuration) * 100;
        progressBar.style.width = `${Math.min(progress, 100)}%`;
        
        for (const playerId of [1, 2]) {
            this.spawnBeats(playerId, adjustedTime);
            this.updateDots(playerId, adjustedTime);
            this.checkMissedBeats(playerId, adjustedTime);
        }
        
        if (currentTime >= this.gameDuration) {
            this.end();
            return;
        }
        
        requestAnimationFrame(() => this.gameLoop());
    }
    
    spawnBeats(playerId, currentTime) {
        const player = this.players[playerId];
        const spawnWindow = 1000;
        
        while (player.currentBeatIndex < this.beats.length) {
            const beat = this.beats[player.currentBeatIndex];
            const timeUntilBeat = beat.time - currentTime;
            
            if (timeUntilBeat <= spawnWindow && timeUntilBeat > 0) {
                this.createDot(playerId, beat);
                player.currentBeatIndex++;
            } else if (timeUntilBeat > spawnWindow) {
                break;
            } else {
                player.currentBeatIndex++;
            }
        }
    }
    
    createDot(playerId, beat) {
        const player = this.players[playerId];
        
        const dot = document.createElement('div');
        dot.className = `dot ${beat.color}`;
        dot.dataset.id = beat.id;
        dot.dataset.time = beat.time;
        dot.dataset.color = beat.color;
        dot.dataset.order = beat.order || 0;
        
        const x = beat.position.x * 100;
        const y = beat.position.y * 100;
        
        dot.style.left = `${x}%`;
        dot.style.top = `${y}%`;
        dot.style.transform = 'translate(-50%, -50%) scale(0.3)';
        dot.style.opacity = '0.3';
        
        if (beat.order) {
            const orderLabel = document.createElement('span');
            orderLabel.className = 'dot-order';
            orderLabel.textContent = beat.order;
            dot.appendChild(orderLabel);
        }
        
        const dotData = {
            element: dot,
            beat: beat,
            startTime: performance.now() - this.startTime - this.parentGame.audioDelay,
            clicked: false
        };
        
        player.dots.push(dotData);
        player.gameArea.appendChild(dot);
        player.totalBeats++;
        
        dot.addEventListener('click', (e) => this.handleDotClick(e, playerId, dotData));
        dot.addEventListener('touchstart', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.handleDotClick(e, playerId, dotData);
        }, { passive: false });
    }
    
    updateDots(playerId, currentTime) {
        const player = this.players[playerId];
        
        player.dots.forEach(dotData => {
            if (dotData.clicked) return;
            
            const timeUntilBeat = dotData.beat.time - currentTime;
            const totalWindow = 1000;
            const progress = 1 - (Math.abs(timeUntilBeat) / totalWindow);
            
            let scale, opacity;
            
            if (timeUntilBeat > 0) {
                scale = 0.3 + (progress * 0.7);
                opacity = 0.3 + (progress * 0.7);
            } else {
                scale = 1 - (Math.abs(progress) * 0.7);
                opacity = 1 - (Math.abs(progress) * 0.7);
            }
            
            dotData.element.style.transform = `translate(-50%, -50%) scale(${scale})`;
            dotData.element.style.opacity = Math.max(0, opacity);
        });
    }
    
    checkMissedBeats(playerId, currentTime) {
        const player = this.players[playerId];
        const missWindow = 300;
        
        player.dots = player.dots.filter(dotData => {
            if (dotData.clicked) {
                if (currentTime - dotData.beat.time > 500) {
                    if (dotData.element.parentNode) {
                        dotData.element.remove();
                    }
                    return false;
                }
                return true;
            }
            
            if (currentTime - dotData.beat.time > missWindow) {
                this.handleMiss(playerId, dotData);
                if (dotData.element.parentNode) {
                    dotData.element.remove();
                }
                return false;
            }
            
            return true;
        });
    }
    
    handleDotClick(event, playerId, dotData) {
        const player = this.players[playerId];
        const settings = this.parentGame.config.getDifficultySettings();
        
        if (!this.isPlaying || dotData.clicked) return;
        
        if (settings.requireOrder && dotData.beat.order) {
            if (dotData.beat.order !== player.nextOrder) {
                player.combo = 0;
                this.updatePlayerUI(playerId);
                this.showFeedback(playerId, 'WRONG ORDER', 'miss', dotData.element);
                return;
            }
        }
        
        const currentTime = performance.now() - this.startTime - this.parentGame.audioDelay;
        const timeDifference = currentTime - dotData.beat.time;
        const absDifference = Math.abs(timeDifference);
        
        dotData.clicked = true;
        dotData.element.style.pointerEvents = 'none';
        
        let scoreGain = 0;
        let feedback = '';
        let feedbackType = '';
        
        if (absDifference <= settings.hitWindow.perfect) {
            scoreGain = 300;
            feedback = 'PERFECT!';
            feedbackType = 'perfect';
            player.perfectCount++;
        } else if (absDifference <= settings.hitWindow.great) {
            scoreGain = 200;
            feedback = 'GREAT!';
            feedbackType = 'great';
        } else if (absDifference <= settings.hitWindow.good) {
            scoreGain = 100;
            feedback = 'GOOD!';
            feedbackType = 'good';
        } else {
            scoreGain = 50;
            feedback = 'MISS';
            feedbackType = 'miss';
            player.combo = 0;
        }
        
        if (feedbackType !== 'miss') {
            player.combo++;
            player.totalHits++;
            
            if (player.combo > player.maxCombo) {
                player.maxCombo = player.combo;
            }
            
            const comboBonus = Math.floor(player.combo / 10);
            scoreGain += comboBonus * 50;
            
            if (settings.requireOrder && dotData.beat.order) {
                player.nextOrder++;
                if (player.nextOrder > settings.maxSimultaneousDots) {
                    player.nextOrder = 1;
                }
            }
        }
        
        player.score += scoreGain;
        this.updatePlayerUI(playerId);
        
        this.showFeedback(playerId, feedback, feedbackType, dotData.element);
        this.animateDotHit(dotData);
    }
    
    handleMiss(playerId, dotData) {
        const player = this.players[playerId];
        
        player.combo = 0;
        player.nextOrder = 1;
        this.updatePlayerUI(playerId);
        this.showFeedback(playerId, 'MISS', 'miss', dotData.element);
    }
    
    updatePlayerUI(playerId) {
        const player = this.players[playerId];
        
        player.scoreElement.textContent = player.score.toLocaleString();
        player.comboElement.textContent = player.combo;
        
        const accuracy = player.totalBeats > 0 
            ? Math.round((player.totalHits / player.totalBeats) * 100) 
            : 0;
        player.accuracyElement.textContent = `${accuracy}%`;
    }
    
    showFeedback(playerId, text, type, targetElement) {
        const player = this.players[playerId];
        
        player.feedbackElement.textContent = text;
        player.feedbackElement.className = `feedback ${type}`;
        
        if (targetElement) {
            const rect = targetElement.getBoundingClientRect();
            const gameRect = player.gameArea.getBoundingClientRect();
            player.feedbackElement.style.left = `${rect.left - gameRect.left + rect.width / 2}px`;
            player.feedbackElement.style.top = `${rect.top - gameRect.top}px`;
        } else {
            player.feedbackElement.style.left = '50%';
            player.feedbackElement.style.top = '50%';
        }
        
        player.feedbackElement.style.transform = 'translate(-50%, -50%)';
        player.feedbackElement.classList.remove('hidden');
        
        setTimeout(() => {
            player.feedbackElement.classList.add('hidden');
        }, 800);
    }
    
    animateDotHit(dotData) {
        dotData.element.style.animation = 'feedbackPop 0.3s ease-out';
        dotData.element.style.transform = 'translate(-50%, -50%) scale(1.5)';
        dotData.element.style.opacity = '0';
        
        setTimeout(() => {
            if (dotData.element.parentNode) {
                dotData.element.remove();
            }
        }, 300);
    }
    
    async end() {
        this.isPlaying = false;
        this.showResult();
    }
    
    showResult() {
        const p1 = this.players[1];
        const p2 = this.players[2];
        
        document.getElementById('battle-p1-score').textContent = p1.score.toLocaleString();
        document.getElementById('battle-p2-score').textContent = p2.score.toLocaleString();
        
        const p1Accuracy = p1.totalBeats > 0 ? Math.round((p1.totalHits / p1.totalBeats) * 100) : 0;
        const p2Accuracy = p2.totalBeats > 0 ? Math.round((p2.totalHits / p2.totalBeats) * 100) : 0;
        
        document.getElementById('battle-p1-accuracy').textContent = `${p1Accuracy}%`;
        document.getElementById('battle-p2-accuracy').textContent = `${p2Accuracy}%`;
        
        document.getElementById('battle-p1-combo').textContent = p1.maxCombo;
        document.getElementById('battle-p2-combo').textContent = p2.maxCombo;
        
        const winnerElement = document.getElementById('battle-winner');
        
        if (p1.score > p2.score) {
            winnerElement.textContent = '玩家 1 获胜!';
            winnerElement.className = 'player1-win';
        } else if (p2.score > p1.score) {
            winnerElement.textContent = '玩家 2 获胜!';
            winnerElement.className = 'player2-win';
        } else {
            winnerElement.textContent = '平局!';
            winnerElement.className = 'draw';
        }
        
        this.parentGame.showScreen('battle-result');
    }
}

class RhythmGame {
    constructor() {
        this.audioContext = null;
        this.isPlaying = false;
        this.isPaused = false;
        this.startTime = 0;
        this.pauseTime = 0;
        
        this.score = 0;
        this.combo = 0;
        this.maxCombo = 0;
        this.perfectCount = 0;
        this.totalHits = 0;
        this.totalBeats = 0;
        this.gameDuration = 60000;
        
        this.audioDelay = 0;
        this.STORAGE_KEY_DELAY = 'rhythm_game_audio_delay';
        this.STORAGE_KEY_PENDING_SCORE = 'rhythm_game_pending_score';
        
        this.beats = [];
        this.currentBeatIndex = 0;
        this.dots = [];
        this.nextOrder = 1;
        
        this.gameArea = null;
        this.progressBar = null;
        this.scoreElement = null;
        this.comboElement = null;
        this.feedbackElement = null;
        
        this.dotPositions = [
            { x: 0.25, y: 0.30 },
            { x: 0.50, y: 0.22 },
            { x: 0.75, y: 0.30 },
            { x: 0.25, y: 0.55 },
            { x: 0.50, y: 0.45 },
            { x: 0.75, y: 0.55 },
            { x: 0.35, y: 0.70 },
            { x: 0.65, y: 0.70 }
        ];
        
        this.colors = ['blue', 'purple', 'orange', 'green'];
        
        this.pendingScore = null;
        this.config = new GameConfig();
        this.musicLibrary = new MusicLibrary();
        this.battleGame = new BattleGame(this);
        
        this.init();
    }
    
    init() {
        this.loadAudioDelay();
        this.checkPendingScore();
        this.cacheElements();
        this.bindEvents();
        this.renderMusicList();
    }
    
    loadAudioDelay() {
        try {
            const savedDelay = localStorage.getItem(this.STORAGE_KEY_DELAY);
            if (savedDelay !== null) {
                this.audioDelay = parseInt(savedDelay, 10);
            }
        } catch (e) {
            console.warn('Could not load audio delay:', e);
        }
    }
    
    saveAudioDelay(delay) {
        this.audioDelay = delay;
        try {
            localStorage.setItem(this.STORAGE_KEY_DELAY, delay.toString());
        } catch (e) {
            console.warn('Could not save audio delay:', e);
        }
    }
    
    checkPendingScore() {
        try {
            const pending = localStorage.getItem(this.STORAGE_KEY_PENDING_SCORE);
            if (pending) {
                this.pendingScore = JSON.parse(pending);
            }
        } catch (e) {
            console.warn('Could not check pending score:', e);
        }
    }
    
    savePendingScore(score, name) {
        const pending = {
            score: score,
            name: name || '匿名玩家',
            timestamp: Date.now()
        };
        try {
            localStorage.setItem(this.STORAGE_KEY_PENDING_SCORE, JSON.stringify(pending));
            this.pendingScore = pending;
        } catch (e) {
            console.warn('Could not save pending score:', e);
        }
    }
    
    clearPendingScore() {
        try {
            localStorage.removeItem(this.STORAGE_KEY_PENDING_SCORE);
            this.pendingScore = null;
        } catch (e) {
            console.warn('Could not clear pending score:', e);
        }
    }
    
    async retrySubmitPendingScore() {
        if (!this.pendingScore) return false;
        
        const statusElement = document.getElementById('pending-score-notice');
        
        try {
            const response = await fetch('http://localhost:3000/api/scores', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    name: this.pendingScore.name,
                    score: this.pendingScore.score
                })
            });
            
            if (response.ok) {
                this.clearPendingScore();
                if (statusElement) {
                    statusElement.classList.add('hidden');
                }
                alert('分数提交成功！');
                return true;
            }
        } catch (error) {
            console.error('Retry submit failed:', error);
        }
        
        return false;
    }
    
    cacheElements() {
        this.gameArea = document.getElementById('game-area');
        this.progressBar = document.getElementById('progress-bar');
        this.scoreElement = document.getElementById('current-score');
        this.comboElement = document.getElementById('current-combo');
        this.feedbackElement = document.getElementById('feedback');
        
        this.screens = {
            start: document.getElementById('start-screen'),
            game: document.getElementById('game-screen'),
            battle: document.getElementById('battle-screen'),
            result: document.getElementById('result-screen'),
            'battle-result': document.getElementById('battle-result-screen'),
            scoreboard: document.getElementById('scoreboard-screen'),
            pause: document.getElementById('pause-screen')
        };
        
        this.buttons = {
            start: document.getElementById('start-btn'),
            scoreboard: document.getElementById('scoreboard-btn'),
            restart: document.getElementById('restart-btn'),
            menu: document.getElementById('menu-btn'),
            back: document.getElementById('back-btn'),
            submit: document.getElementById('submit-btn'),
            retrySubmit: document.getElementById('retry-submit-btn'),
            retrySubmitResult: document.getElementById('retry-submit-result-btn'),
            pause: document.getElementById('pause-btn'),
            resume: document.getElementById('resume-btn'),
            quit: document.getElementById('quit-btn'),
            battleRestart: document.getElementById('battle-restart-btn'),
            battleMenu: document.getElementById('battle-menu-btn'),
            battlePause: document.getElementById('battle-pause-btn')
        };
        
        this.delaySlider = document.getElementById('delay-slider');
        this.delayValue = document.getElementById('delay-value');
        this.pendingNotice = document.getElementById('pending-score-notice');
        this.musicListContainer = document.getElementById('music-list');
        this.musicUploadInput = document.getElementById('music-upload-input');
        
        if (this.delaySlider) {
            this.delaySlider.value = this.audioDelay;
        }
        if (this.delayValue) {
            this.delayValue.textContent = `${this.audioDelay}ms`;
        }
        
        if (this.pendingNotice && this.pendingScore) {
            this.pendingNotice.classList.remove('hidden');
        }
    }
    
    bindEvents() {
        this.buttons.start.addEventListener('click', () => this.startGame());
        this.buttons.scoreboard.addEventListener('click', () => this.showScoreboard());
        this.buttons.restart.addEventListener('click', () => this.startGame());
        this.buttons.menu.addEventListener('click', () => this.showScreen('start'));
        this.buttons.back.addEventListener('click', () => this.showScreen('start'));
        this.buttons.submit.addEventListener('click', () => this.submitScore());
        
        if (this.buttons.retrySubmit) {
            this.buttons.retrySubmit.addEventListener('click', () => this.retrySubmitPendingScore());
        }
        
        if (this.buttons.retrySubmitResult) {
            this.buttons.retrySubmitResult.addEventListener('click', () => this.retrySubmitCurrentScore());
        }
        
        if (this.buttons.pause) {
            this.buttons.pause.addEventListener('click', () => this.pauseGame());
        }
        
        if (this.buttons.resume) {
            this.buttons.resume.addEventListener('click', () => this.resumeGame());
        }
        
        if (this.buttons.quit) {
            this.buttons.quit.addEventListener('click', () => this.quitGame());
        }
        
        if (this.buttons.battleRestart) {
            this.buttons.battleRestart.addEventListener('click', () => this.startBattleGame());
        }
        
        if (this.buttons.battleMenu) {
            this.buttons.battleMenu.addEventListener('click', () => this.showScreen('start'));
        }
        
        if (this.buttons.battlePause) {
            this.buttons.battlePause.addEventListener('click', () => this.pauseGame());
        }
        
        if (this.delaySlider) {
            this.delaySlider.addEventListener('input', (e) => {
                const value = parseInt(e.target.value, 10);
                if (this.delayValue) {
                    this.delayValue.textContent = `${value}ms`;
                }
                this.saveAudioDelay(value);
            });
        }
        
        if (this.musicUploadInput) {
            this.musicUploadInput.addEventListener('change', (e) => this.handleMusicUpload(e));
        }
        
        document.querySelectorAll('.mode-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.config.gameMode = btn.dataset.mode;
            });
        });
        
        document.querySelectorAll('.difficulty-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.difficulty-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.config.difficulty = btn.dataset.difficulty;
            });
        });
        
        window.addEventListener('online', () => {
            if (this.pendingScore) {
                this.retrySubmitPendingScore();
            }
        });
        
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible' && this.pendingScore) {
                this.retrySubmitPendingScore();
            }
        });
    }
    
    async handleMusicUpload(event) {
        const files = event.target.files;
        if (!files || files.length === 0) return;
        
        if (!this.audioContext) {
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
        }
        
        for (const file of files) {
            try {
                await this.musicLibrary.addMusic(file, this.audioContext);
            } catch (error) {
                console.error('Failed to add music:', error);
                alert(`无法添加音乐 "${file.name}": ${error.message}`);
            }
        }
        
        this.renderMusicList();
        event.target.value = '';
    }
    
    renderMusicList() {
        if (!this.musicListContainer) return;
        
        this.musicListContainer.innerHTML = '';
        
        if (this.musicLibrary.musics.length === 0) {
            this.musicListContainer.innerHTML = '<div class="empty-list">暂无音乐</div>';
            return;
        }
        
        this.musicLibrary.musics.forEach(music => {
            const item = document.createElement('div');
            item.className = 'music-item' + (music.id === this.musicLibrary.selectedMusicId ? ' active' : '');
            
            const duration = this.formatDuration(music.duration);
            
            item.innerHTML = `
                <div class="music-info">
                    <span class="music-icon">🎵</span>
                    <div class="music-details">
                        <span class="music-name">${music.name}</span>
                        <span class="music-duration">${duration}</span>
                    </div>
                </div>
                ${!music.isDefault ? `<div class="music-actions">
                    <button class="music-delete-btn" data-id="${music.id}">删除</button>
                </div>` : ''}
            `;
            
            item.addEventListener('click', (e) => {
                if (e.target.classList.contains('music-delete-btn')) return;
                
                document.querySelectorAll('.music-item').forEach(m => m.classList.remove('active'));
                item.classList.add('active');
                this.musicLibrary.selectMusic(music.id);
            });
            
            const deleteBtn = item.querySelector('.music-delete-btn');
            if (deleteBtn) {
                deleteBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (confirm(`确定要删除音乐 "${music.name}" 吗？`)) {
                        this.musicLibrary.removeMusic(music.id);
                        this.renderMusicList();
                    }
                });
            }
            
            this.musicListContainer.appendChild(item);
        });
    }
    
    formatDuration(ms) {
        const seconds = Math.floor(ms / 1000);
        const minutes = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${minutes}:${secs.toString().padStart(2, '0')}`;
    }
    
    generateBeats(music) {
        const settings = this.config.getDifficultySettings();
        this.beats = [];
        
        if (music && music.beats && music.beats.length > 0) {
            this.gameDuration = music.duration;
            
            for (let i = 0; i < music.beats.length; i++) {
                if (Math.random() <= settings.beatDensity) {
                    const beat = music.beats[i];
                    const position = this.dotPositions[Math.floor(Math.random() * this.dotPositions.length)];
                    const color = this.colors[Math.floor(Math.random() * this.colors.length)];
                    
                    this.beats.push({
                        time: beat,
                        position: { ...position },
                        color: color,
                        id: `beat-${beat}-${Math.random().toString(36).substr(2, 9)}`,
                        order: null
                    });
                }
            }
        } else {
            this.gameDuration = 60000;
            const bpm = 120;
            const beatInterval = 60000 / bpm;
            
            for (let time = 1000; time < this.gameDuration - 2000; time += beatInterval) {
                if (Math.random() <= settings.beatDensity) {
                    const position = this.dotPositions[Math.floor(Math.random() * this.dotPositions.length)];
                    const color = this.colors[Math.floor(Math.random() * this.colors.length)];
                    
                    this.beats.push({
                        time: time,
                        position: { ...position },
                        color: color,
                        id: `beat-${time}-${Math.random().toString(36).substr(2, 9)}`,
                        order: null
                    });
                }
            }
        }
        
        this.addOrderToBeats();
    }
    
    addOrderToBeats() {
        const settings = this.config.getDifficultySettings();
        if (!settings.requireOrder) return;
        
        let order = 1;
        for (let i = 0; i < this.beats.length; i++) {
            this.beats[i].order = order++;
            if (order > settings.maxSimultaneousDots) {
                order = 1;
            }
        }
    }
    
    showScreen(screenName) {
        if (!this.screens || !this.screens[screenName]) {
            console.error(`Screen not found: ${screenName}`);
            return;
        }
        
        Object.entries(this.screens).forEach(([name, screen]) => {
            if (screen) {
                if (name === screenName) {
                    screen.classList.remove('hidden');
                } else {
                    screen.classList.add('hidden');
                }
            }
        });
    }
    
    startGame() {
        if (this.config.gameMode === 'battle') {
            this.startBattleGame();
        } else {
            this.startSingleGame();
        }
    }
    
    async startSingleGame() {
        try {
            this.resetGame();
            this.showScreen('game');
            
            await this.initAudio();
            
            const music = this.musicLibrary.getSelectedMusic();
            this.generateBeats(music);
            
            this.isPlaying = true;
            this.isPaused = false;
            this.startTime = performance.now();
            this.gameLoop();
        } catch (error) {
            console.error('Failed to start game:', error);
            this.showScreen('start');
            alert('游戏启动失败: ' + error.message);
        }
    }
    
    async startBattleGame() {
        try {
            await this.initAudio();
            this.showScreen('battle');
            this.battleGame.start();
        } catch (error) {
            console.error('Failed to start battle game:', error);
            this.showScreen('start');
            alert('游戏启动失败: ' + error.message);
        }
    }
    
    resetGame() {
        this.score = 0;
        this.combo = 0;
        this.maxCombo = 0;
        this.perfectCount = 0;
        this.totalHits = 0;
        this.totalBeats = 0;
        this.currentBeatIndex = 0;
        this.dots = [];
        this.nextOrder = 1;
        this.isPlaying = false;
        this.isPaused = false;
        
        this.gameArea.innerHTML = '';
        this.updateScore(0);
        this.updateCombo(0);
        this.progressBar.style.width = '0%';
        
        const submitStatus = document.getElementById('submit-status');
        if (submitStatus) {
            submitStatus.classList.add('hidden');
        }
    }
    
    async initAudio() {
        if (!this.audioContext) {
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
        }
        
        if (this.audioContext.state === 'suspended') {
            await this.audioContext.resume();
        }
    }
    
    pauseGame() {
        if (!this.isPlaying || this.isPaused) return;
        
        this.isPaused = true;
        this.pauseTime = performance.now();
        this.showScreen('pause');
    }
    
    resumeGame() {
        if (!this.isPaused) return;
        
        const pauseDuration = performance.now() - this.pauseTime;
        this.startTime += pauseDuration;
        this.isPaused = false;
        
        if (this.config.gameMode === 'battle') {
            this.showScreen('battle');
        } else {
            this.showScreen('game');
        }
        
        if (this.config.gameMode === 'battle') {
            this.battleGame.isPaused = false;
            this.battleGame.startTime += pauseDuration;
            requestAnimationFrame(() => this.battleGame.gameLoop());
        } else {
            requestAnimationFrame(() => this.gameLoop());
        }
    }
    
    quitGame() {
        this.isPlaying = false;
        this.isPaused = false;
        this.battleGame.isPlaying = false;
        this.showScreen('start');
    }
    
    gameLoop() {
        if (!this.isPlaying || this.isPaused) return;
        
        const currentTime = performance.now() - this.startTime;
        const adjustedTime = currentTime - this.audioDelay;
        
        const progress = (currentTime / this.gameDuration) * 100;
        this.progressBar.style.width = `${Math.min(progress, 100)}%`;
        
        this.spawnBeats(adjustedTime);
        this.updateDots(adjustedTime);
        this.checkMissedBeats(adjustedTime);
        
        if (currentTime >= this.gameDuration) {
            this.endGame();
            return;
        }
        
        requestAnimationFrame(() => this.gameLoop());
    }
    
    spawnBeats(currentTime) {
        const settings = this.config.getDifficultySettings();
        const spawnWindow = 1000;
        
        while (this.currentBeatIndex < this.beats.length) {
            const beat = this.beats[this.currentBeatIndex];
            const timeUntilBeat = beat.time - currentTime;
            
            if (timeUntilBeat <= spawnWindow && timeUntilBeat > 0) {
                this.createDot(beat);
                this.currentBeatIndex++;
            } else if (timeUntilBeat > spawnWindow) {
                break;
            } else {
                this.currentBeatIndex++;
            }
        }
    }
    
    createDot(beat) {
        const dot = document.createElement('div');
        dot.className = `dot ${beat.color}`;
        dot.dataset.id = beat.id;
        dot.dataset.time = beat.time;
        dot.dataset.color = beat.color;
        dot.dataset.order = beat.order || 0;
        
        const x = beat.position.x * 100;
        const y = beat.position.y * 100;
        
        dot.style.left = `${x}%`;
        dot.style.top = `${y}%`;
        dot.style.transform = 'translate(-50%, -50%) scale(0.3)';
        dot.style.opacity = '0.3';
        
        if (beat.order) {
            const orderLabel = document.createElement('span');
            orderLabel.className = 'dot-order';
            orderLabel.textContent = beat.order;
            dot.appendChild(orderLabel);
        }
        
        const dotData = {
            element: dot,
            beat: beat,
            startTime: performance.now() - this.startTime - this.audioDelay,
            clicked: false
        };
        
        this.dots.push(dotData);
        this.gameArea.appendChild(dot);
        this.totalBeats++;
        
        dot.addEventListener('click', (e) => this.handleDotClick(e, dotData));
        dot.addEventListener('touchstart', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.handleDotClick(e, dotData);
        }, { passive: false });
    }
    
    updateDots(currentTime) {
        this.dots.forEach(dotData => {
            if (dotData.clicked) return;
            
            const timeUntilBeat = dotData.beat.time - currentTime;
            const totalWindow = 1000;
            const progress = 1 - (Math.abs(timeUntilBeat) / totalWindow);
            
            let scale, opacity;
            
            if (timeUntilBeat > 0) {
                scale = 0.3 + (progress * 0.7);
                opacity = 0.3 + (progress * 0.7);
            } else {
                scale = 1 - (Math.abs(progress) * 0.7);
                opacity = 1 - (Math.abs(progress) * 0.7);
            }
            
            dotData.element.style.transform = `translate(-50%, -50%) scale(${scale})`;
            dotData.element.style.opacity = Math.max(0, opacity);
        });
    }
    
    checkMissedBeats(currentTime) {
        const missWindow = 300;
        
        this.dots = this.dots.filter(dotData => {
            if (dotData.clicked) {
                if (currentTime - dotData.beat.time > 500) {
                    if (dotData.element.parentNode) {
                        dotData.element.remove();
                    }
                    return false;
                }
                return true;
            }
            
            if (currentTime - dotData.beat.time > missWindow) {
                this.handleMiss(dotData);
                if (dotData.element.parentNode) {
                    dotData.element.remove();
                }
                return false;
            }
            
            return true;
        });
    }
    
    handleDotClick(event, dotData) {
        const settings = this.config.getDifficultySettings();
        
        if (!this.isPlaying || this.isPaused || dotData.clicked) return;
        
        if (settings.requireOrder && dotData.beat.order) {
            if (dotData.beat.order !== this.nextOrder) {
                this.combo = 0;
                this.updateCombo(0);
                this.showFeedback('WRONG ORDER', 'miss', dotData.element);
                return;
            }
        }
        
        const currentTime = performance.now() - this.startTime - this.audioDelay;
        const timeDifference = currentTime - dotData.beat.time;
        const absDifference = Math.abs(timeDifference);
        
        dotData.clicked = true;
        dotData.element.style.pointerEvents = 'none';
        
        let scoreGain = 0;
        let feedback = '';
        let feedbackType = '';
        
        if (absDifference <= settings.hitWindow.perfect) {
            scoreGain = 300;
            feedback = 'PERFECT!';
            feedbackType = 'perfect';
            this.perfectCount++;
        } else if (absDifference <= settings.hitWindow.great) {
            scoreGain = 200;
            feedback = 'GREAT!';
            feedbackType = 'great';
        } else if (absDifference <= settings.hitWindow.good) {
            scoreGain = 100;
            feedback = 'GOOD!';
            feedbackType = 'good';
        } else {
            scoreGain = 50;
            feedback = 'MISS';
            feedbackType = 'miss';
            this.combo = 0;
        }
        
        if (feedbackType !== 'miss') {
            this.combo++;
            this.totalHits++;
            
            if (this.combo > this.maxCombo) {
                this.maxCombo = this.combo;
            }
            
            const comboBonus = Math.floor(this.combo / 10);
            scoreGain += comboBonus * 50;
            
            if (settings.requireOrder && dotData.beat.order) {
                this.nextOrder++;
                if (this.nextOrder > settings.maxSimultaneousDots) {
                    this.nextOrder = 1;
                }
            }
        }
        
        this.score += scoreGain;
        this.updateScore(this.score);
        this.updateCombo(this.combo);
        
        this.showFeedback(feedback, feedbackType, dotData.element);
        this.animateDotHit(dotData);
    }
    
    handleMiss(dotData) {
        this.combo = 0;
        this.nextOrder = 1;
        this.updateCombo(0);
        this.showFeedback('MISS', 'miss', dotData.element);
    }
    
    updateScore(score) {
        this.scoreElement.textContent = score.toLocaleString();
    }
    
    updateCombo(combo) {
        this.comboElement.textContent = combo;
        if (combo > 0) {
            this.comboElement.style.animation = 'feedbackPop 0.3s ease-out';
            setTimeout(() => {
                this.comboElement.style.animation = '';
            }, 300);
        }
    }
    
    showFeedback(text, type, targetElement = null) {
        this.feedbackElement.textContent = text;
        this.feedbackElement.className = `feedback ${type}`;
        
        if (targetElement) {
            const rect = targetElement.getBoundingClientRect();
            const gameRect = this.gameArea.getBoundingClientRect();
            this.feedbackElement.style.left = `${rect.left - gameRect.left + rect.width / 2}px`;
            this.feedbackElement.style.top = `${rect.top - gameRect.top}px`;
        } else {
            this.feedbackElement.style.left = '50%';
            this.feedbackElement.style.top = '50%';
        }
        
        this.feedbackElement.style.transform = 'translate(-50%, -50%)';
        this.feedbackElement.classList.remove('hidden');
        
        setTimeout(() => {
            this.feedbackElement.classList.add('hidden');
        }, 800);
    }
    
    animateDotHit(dotData) {
        dotData.element.style.animation = 'feedbackPop 0.3s ease-out';
        dotData.element.style.transform = 'translate(-50%, -50%) scale(1.5)';
        dotData.element.style.opacity = '0';
        
        setTimeout(() => {
            if (dotData.element.parentNode) {
                dotData.element.remove();
            }
        }, 300);
    }
    
    async endGame() {
        this.isPlaying = false;
        
        if (this.audioContext) {
            await this.audioContext.suspend();
        }
        
        this.dots.forEach(dotData => {
            if (dotData.element.parentNode) {
                dotData.element.remove();
            }
        });
        this.dots = [];
        
        this.showResult();
    }
    
    showResult() {
        document.getElementById('final-score').textContent = this.score.toLocaleString();
        document.getElementById('max-combo').textContent = this.maxCombo;
        document.getElementById('perfect-count').textContent = this.perfectCount;
        
        const accuracy = this.totalBeats > 0 ? Math.round((this.totalHits / this.totalBeats) * 100) : 0;
        document.getElementById('accuracy').textContent = `${accuracy}%`;
        
        let rank = 'C';
        if (this.score >= 80000) rank = 'S';
        else if (this.score >= 60000) rank = 'A';
        else if (this.score >= 40000) rank = 'B';
        
        document.getElementById('rank').textContent = rank;
        
        document.getElementById('name-input').classList.remove('hidden');
        document.getElementById('submit-btn').disabled = false;
        
        const submitStatus = document.getElementById('submit-status');
        if (submitStatus) {
            submitStatus.classList.add('hidden');
        }
        
        if (this.buttons.retrySubmitResult) {
            this.buttons.retrySubmitResult.classList.add('hidden');
        }
        
        this.showScreen('result');
    }
    
    async showScoreboard() {
        this.showScreen('scoreboard');
        
        const scoreList = document.getElementById('score-list');
        scoreList.innerHTML = '<div class="empty-list">加载中...</div>';
        
        try {
            const response = await fetch('http://localhost:3000/api/scores');
            const scores = await response.json();
            
            if (scores.length === 0) {
                scoreList.innerHTML = '<div class="empty-list">暂无记录</div>';
                return;
            }
            
            scoreList.innerHTML = scores.map((score, index) => {
                let rankClass = '';
                if (index === 0) rankClass = 'first';
                else if (index === 1) rankClass = 'second';
                else if (index === 2) rankClass = 'third';
                
                return `
                    <div class="score-item ${rankClass}">
                        <span class="rank">${index + 1}</span>
                        <span class="name">${score.name || '匿名玩家'}</span>
                        <span class="score">${score.score.toLocaleString()}</span>
                    </div>
                `;
            }).join('');
        } catch (error) {
            console.error('Failed to load scores:', error);
            scoreList.innerHTML = '<div class="empty-list">无法加载排行榜，请确保后端服务已启动</div>';
        }
    }
    
    updateSubmitStatus(message, type) {
        const statusElement = document.getElementById('submit-status');
        if (!statusElement) return;
        
        statusElement.textContent = message;
        statusElement.className = `submit-status ${type}`;
        statusElement.classList.remove('hidden');
    }
    
    async submitScore() {
        const nameInput = document.getElementById('player-name');
        const name = nameInput.value.trim() || '匿名玩家';
        
        this.buttons.submit.disabled = true;
        this.updateSubmitStatus('正在提交分数...', 'pending');
        
        try {
            const response = await fetch('http://localhost:3000/api/scores', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    name: name,
                    score: this.score
                })
            });
            
            if (response.ok) {
                this.updateSubmitStatus('分数提交成功！', 'success');
                document.getElementById('name-input').classList.add('hidden');
                this.clearPendingScore();
                
                if (this.buttons.retrySubmitResult) {
                    this.buttons.retrySubmitResult.classList.add('hidden');
                }
            } else {
                this.handleSubmitFailure(name, '服务器错误');
            }
        } catch (error) {
            console.error('Failed to submit score:', error);
            this.handleSubmitFailure(name, '网络连接失败');
        }
    }
    
    handleSubmitFailure(name, errorMessage) {
        this.savePendingScore(this.score, name);
        
        this.updateSubmitStatus(`${errorMessage}，分数已保存本地！`, 'error');
        this.buttons.submit.disabled = false;
        
        if (this.buttons.retrySubmitResult) {
            this.buttons.retrySubmitResult.classList.remove('hidden');
        }
    }
    
    async retrySubmitCurrentScore() {
        if (!this.pendingScore) return;
        
        this.updateSubmitStatus('正在重试提交...', 'pending');
        
        const success = await this.retrySubmitPendingScore();
        
        if (success) {
            this.updateSubmitStatus('分数提交成功！', 'success');
            document.getElementById('name-input').classList.add('hidden');
            
            if (this.buttons.retrySubmitResult) {
                this.buttons.retrySubmitResult.classList.add('hidden');
            }
        } else {
            this.updateSubmitStatus('提交失败，请检查网络后重试', 'error');
        }
    }
}

document.addEventListener('DOMContentLoaded', () => {
    new RhythmGame();
});
