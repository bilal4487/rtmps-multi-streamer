const express = require('express');
const cors = require('cors');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 5000;

let ffmpegProcesses = {}; // To store multiple FFmpeg processes
let streamStatus = { status: 'idle', message: 'لا يوجد بث قيد التشغيل.' };

const CONFIG_FILE = path.join(__dirname, 'config.json');

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static files from frontend build
app.use(express.static(path.join(__dirname, 'frontend/dist')));

// API Routes

// Endpoint to get config
app.get('/api/config', (req, res) => {
    try {
        const config = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
        res.json(config);
    } catch (error) {
        res.status(500).json({ status: 'error', message: `فشل قراءة ملف الإعدادات: ${error.message}` });
    }
});

// Endpoint to save config
app.post('/api/config', (req, res) => {
    try {
        const newConfig = req.body;
        fs.writeFileSync(CONFIG_FILE, JSON.stringify(newConfig, null, 4), 'utf8');
        res.json({ status: 'success', message: 'تم حفظ الإعدادات بنجاح.' });
    } catch (error) {
        res.status(500).json({ status: 'error', message: `فشل حفظ ملف الإعدادات: ${error.message}` });
    }
});

app.get('/api/stream_status', (req, res) => {
    // Aggregate status from all FFmpeg processes
    const runningStreams = Object.keys(ffmpegProcesses).filter(key => ffmpegProcesses[key] !== null).length;
    if (runningStreams > 0) {
        streamStatus = { status: 'running', message: `البث قيد التشغيل إلى ${runningStreams} وجهة.` };
    } else if (Object.keys(ffmpegProcesses).length > 0) {
        // If there were processes but none are running, they must have stopped or errored
        streamStatus = { status: 'stopped', message: 'تم إيقاف جميع عمليات البث.' };
        ffmpegProcesses = {}; // Clear processes if all stopped
    } else {
        streamStatus = { status: 'idle', message: 'لا يوجد بث قيد التشغيل.' };
    }
    res.json(streamStatus);
});

app.post('/api/start_stream', (req, res) => {
    if (Object.keys(ffmpegProcesses).length > 0) {
        return res.json({ status: 'error', message: 'البث قيد التشغيل بالفعل. يرجى الإيقاف أولاً.' });
    }

    let config;
    try {
        config = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    } catch (error) {
        streamStatus = { status: 'error', message: `فشل قراءة ملف الإعدادات: ${error.message}` };
        return res.json(streamStatus);
    }

    const { m3u8_url, rtmps_destinations, loop_video } = config;

    if (!m3u8_url) {
        streamStatus = { status: 'error', message: 'لم يتم تحديد رابط مصدر الفيديو (M3U8 أو ملف محلي) في config.json.' };
        return res.json(streamStatus);
    }

    if (!rtmps_destinations || rtmps_destinations.length === 0) {
        streamStatus = { status: 'error', message: 'لم يتم تحديد أي وجهات بث RTMPS في config.json.' };
        return res.json(streamStatus);
    }

    // Determine input source
    let inputSource = m3u8_url;
    let inputOptions = [];
    if (m3u8_url.startsWith('./') || m3u8_url.startsWith('/')) { // Assume local file
        if (!fs.existsSync(m3u8_url)) {
            streamStatus = { status: 'error', message: `ملف الفيديو المحلي غير موجود: ${m3u8_url}` };
            return res.json(streamStatus);
        }
        if (loop_video) {
            inputOptions.push('-stream_loop', '-1'); // Loop indefinitely
        }
    }

    const baseCommand = [
        ...inputOptions,
        '-i', inputSource,
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-b:v', '4000k', // High quality bitrate
        '-maxrate', '4500k',
        '-bufsize', '8000k',
        '-pix_fmt', 'yuv420p',
        '-g', '50',
        '-c:a', 'aac',
        '-b:a', '192k', // High quality audio bitrate
        '-ar', '44100',
        '-f', 'flv'
    ];

    const streamPromises = rtmps_destinations.map(dest => {
        return new Promise((resolve, reject) => {
            if (!dest.url || !dest.key) {
                console.error(`وجهة بث غير صالحة: ${JSON.stringify(dest)}`);
                return resolve({ status: 'error', message: `وجهة بث غير صالحة (URL أو Key مفقود) لـ: ${dest.name || 'غير معروف'}` });
            }

            const fullRTMPSUrl = `${dest.url}/${dest.key}`;
            const command = [...baseCommand, fullRTMPSUrl];

            try {
                const ffmpeg = spawn('ffmpeg', command, { stdio: ['ignore', 'pipe', 'pipe'] });
                ffmpegProcesses[dest.name || fullRTMPSUrl] = ffmpeg;

                let errorMessage = '';
                ffmpeg.stderr.on('data', (data) => {
                    const msg = data.toString();
                    console.error(`FFmpeg [${dest.name || 'وجهة غير معروفة'}]: ${msg}`);
                    errorMessage += msg;
                });

                ffmpeg.on('close', (code) => {
                    console.log(`FFmpeg process for ${dest.name || 'وجهة غير معروفة'} exited with code ${code}`);
                    if (code !== 0) {
                        resolve({ status: 'error', message: `FFmpeg خرج برمز ${code} لـ ${dest.name || 'وجهة غير معروفة'}. الأخطاء: ${errorMessage}` });
                    } else {
                        resolve({ status: 'stopped', message: `تم إيقاف البث لـ ${dest.name || 'وجهة غير معروفة'} بشكل طبيعي.` });
                    }
                    delete ffmpegProcesses[dest.name || fullRTMPSUrl];
                });

                ffmpeg.on('error', (err) => {
                    console.error(`فشل بدء عملية FFmpeg لـ ${dest.name || 'وجهة غير معروفة'}:`, err);
                    resolve({ status: 'error', message: `فشل بدء FFmpeg لـ ${dest.name || 'وجهة غير معروفة'}: ${err.message}` });
                    delete ffmpegProcesses[dest.name || fullRTMPSUrl];
                });

                resolve({ status: 'starting', message: `جاري محاولة بدء البث إلى ${dest.name || 'وجهة غير معروفة'}...` });
            } catch (error) {
                resolve({ status: 'error', message: `فشل بدء البث لـ ${dest.name || 'وجهة غير معروفة'}: ${error.message}` });
            }
        });
    });

    Promise.all(streamPromises).then(results => {
        const errors = results.filter(r => r.status === 'error');
        if (errors.length > 0) {
            streamStatus = { status: 'error', message: `حدثت أخطاء في بدء بعض عمليات البث: ${errors.map(e => e.message).join('; ')}` };
        } else {
            streamStatus = { status: 'running', message: `تم بدء البث بنجاح إلى ${rtmps_destinations.length} وجهة.` };
        }
        res.json({ overallStatus: streamStatus, destinationStatuses: results });
    });
});

app.post('/api/stop_stream', (req, res) => {
    if (Object.keys(ffmpegProcesses).length === 0) {
        return res.json({ status: 'error', message: 'لا يوجد بث قيد التشغيل لإيقافه.' });
    }

    const stopResults = [];
    for (const key in ffmpegProcesses) {
        if (ffmpegProcesses[key]) {
            try {
                ffmpegProcesses[key].kill('SIGINT'); // Send interrupt signal to FFmpeg
                stopResults.push({ name: key, status: 'stopping', message: `جاري إيقاف البث لـ ${key}...` });
            } catch (error) {
                stopResults.push({ name: key, status: 'error', message: `فشل إرسال إشارة الإيقاف لـ ${key}: ${error.message}` });
            }
        }
    }
    ffmpegProcesses = {}; // Clear all processes
    streamStatus = { status: 'stopping', message: 'جاري إيقاف جميع عمليات البث بناءً على طلب المستخدم.' };
    res.json({ overallStatus: streamStatus, destinationStopResults: stopResults });
});

// Serve React app for all other routes
app.get('*', (req, res) => {
    const indexPath = path.join(__dirname, 'frontend/dist/index.html');
    if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
    } else {
        res.status(404).send('Frontend build not found. Please run: cd frontend && pnpm run build');
    }
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on port ${PORT}`);
});
