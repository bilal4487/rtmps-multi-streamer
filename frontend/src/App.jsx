import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button.jsx'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Label } from '@/components/ui/label.jsx'
import { Checkbox } from '@/components/ui/checkbox.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Alert, AlertDescription } from '@/components/ui/alert.jsx'
import { Trash2, Plus, Play, Square, Settings, Radio } from 'lucide-react'
import './App.css'

function App() {
  const [config, setConfig] = useState({
    m3u8_url: '',
    loop_video: false,
    rtmps_destinations: []
  })
  const [streamStatus, setStreamStatus] = useState({ status: 'idle', message: 'لا يوجد بث قيد التشغيل.' })
  const [loading, setLoading] = useState(false)
  const [logs, setLogs] = useState('')

  // Fetch config on component mount
  useEffect(() => {
    fetchConfig()
    fetchStreamStatus()
    
    // Poll stream status every 5 seconds
    const interval = setInterval(fetchStreamStatus, 5000)
    return () => clearInterval(interval)
  }, [])

  const fetchConfig = async () => {
    try {
      const response = await fetch('/api/config')
      const data = await response.json()
      setConfig(data)
    } catch (error) {
      console.error('Error fetching config:', error)
      setLogs(prev => prev + `\nخطأ في جلب الإعدادات: ${error.message}`)
    }
  }

  const fetchStreamStatus = async () => {
    try {
      const response = await fetch('/api/stream_status')
      const data = await response.json()
      setStreamStatus(data)
    } catch (error) {
      console.error('Error fetching stream status:', error)
      setStreamStatus({ status: 'error', message: 'تعذر الاتصال بالخادم.' })
    }
  }

  const saveConfig = async () => {
    try {
      setLoading(true)
      const response = await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config)
      })
      const data = await response.json()
      if (data.status === 'success') {
        setLogs(prev => prev + '\nتم حفظ الإعدادات بنجاح.')
      } else {
        setLogs(prev => prev + `\nخطأ في حفظ الإعدادات: ${data.message}`)
      }
    } catch (error) {
      setLogs(prev => prev + `\nخطأ في حفظ الإعدادات: ${error.message}`)
    } finally {
      setLoading(false)
    }
  }

  const startStream = async () => {
    try {
      setLoading(true)
      setLogs(prev => prev + '\nجاري بدء البث...')
      const response = await fetch('/api/start_stream', { method: 'POST' })
      const data = await response.json()
      setLogs(prev => prev + `\n${JSON.stringify(data, null, 2)}`)
      fetchStreamStatus()
    } catch (error) {
      setLogs(prev => prev + `\nخطأ في بدء البث: ${error.message}`)
    } finally {
      setLoading(false)
    }
  }

  const stopStream = async () => {
    try {
      setLoading(true)
      setLogs(prev => prev + '\nجاري إيقاف البث...')
      const response = await fetch('/api/stop_stream', { method: 'POST' })
      const data = await response.json()
      setLogs(prev => prev + `\n${JSON.stringify(data, null, 2)}`)
      fetchStreamStatus()
    } catch (error) {
      setLogs(prev => prev + `\nخطأ في إيقاف البث: ${error.message}`)
    } finally {
      setLoading(false)
    }
  }

  const addDestination = () => {
    setConfig(prev => ({
      ...prev,
      rtmps_destinations: [...prev.rtmps_destinations, { name: '', url: '', key: '' }]
    }))
  }

  const removeDestination = (index) => {
    setConfig(prev => ({
      ...prev,
      rtmps_destinations: prev.rtmps_destinations.filter((_, i) => i !== index)
    }))
  }

  const updateDestination = (index, field, value) => {
    setConfig(prev => ({
      ...prev,
      rtmps_destinations: prev.rtmps_destinations.map((dest, i) => 
        i === index ? { ...dest, [field]: value } : dest
      )
    }))
  }

  const getStatusColor = (status) => {
    switch (status) {
      case 'running': return 'bg-green-500'
      case 'error': return 'bg-red-500'
      case 'stopping': return 'bg-yellow-500'
      default: return 'bg-gray-500'
    }
  }

  const getStatusIcon = (status) => {
    switch (status) {
      case 'running': return <Radio className="h-4 w-4 animate-pulse" />
      case 'error': return <Square className="h-4 w-4" />
      default: return <Square className="h-4 w-4" />
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 p-4" dir="rtl">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="text-center py-8">
          <h1 className="text-4xl font-bold text-gray-900 mb-2">نظام بث RTMPS متعدد المنصات</h1>
          <p className="text-gray-600">بث الفيديو المباشر إلى منصات متعددة بجودة عالية</p>
        </div>

        {/* Stream Status Card */}
        <Card className="border-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              {getStatusIcon(streamStatus.status)}
              حالة البث الحالية
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-4 mb-4">
              <Badge className={`${getStatusColor(streamStatus.status)} text-white`}>
                {streamStatus.status}
              </Badge>
              <span className="text-gray-700">{streamStatus.message}</span>
            </div>
            
            <div className="flex gap-4">
              <Button 
                onClick={startStream} 
                disabled={loading || streamStatus.status === 'running'}
                className="bg-green-600 hover:bg-green-700"
              >
                <Play className="h-4 w-4 mr-2" />
                بدء البث
              </Button>
              <Button 
                onClick={stopStream} 
                disabled={loading || streamStatus.status === 'idle'}
                variant="destructive"
              >
                <Square className="h-4 w-4 mr-2" />
                إيقاف البث
              </Button>
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Configuration Card */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Settings className="h-5 w-5" />
                إعدادات البث
              </CardTitle>
              <CardDescription>
                قم بتكوين مصدر الفيديو ووجهات البث
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Video Source */}
              <div className="space-y-2">
                <Label htmlFor="videoSource">مصدر الفيديو (M3U8 أو ملف محلي)</Label>
                <Input
                  id="videoSource"
                  value={config.m3u8_url}
                  onChange={(e) => setConfig(prev => ({ ...prev, m3u8_url: e.target.value }))}
                  placeholder="أدخل رابط M3U8 أو مسار ملف الفيديو"
                />
              </div>

              {/* Loop Video Checkbox */}
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="loopVideo"
                  checked={config.loop_video}
                  onCheckedChange={(checked) => setConfig(prev => ({ ...prev, loop_video: checked }))}
                />
                <Label htmlFor="loopVideo">تكرار الفيديو (للملفات المحلية)</Label>
              </div>

              {/* RTMPS Destinations */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <Label className="text-lg font-semibold">وجهات البث (RTMPS)</Label>
                  <Button onClick={addDestination} size="sm" variant="outline">
                    <Plus className="h-4 w-4 mr-2" />
                    إضافة وجهة
                  </Button>
                </div>

                {config.rtmps_destinations.map((dest, index) => (
                  <Card key={index} className="p-4 bg-gray-50">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="font-medium">وجهة البث #{index + 1}</h4>
                        <Button
                          onClick={() => removeDestination(index)}
                          size="sm"
                          variant="destructive"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                      
                      <div className="grid grid-cols-1 gap-3">
                        <div>
                          <Label>الاسم</Label>
                          <Input
                            value={dest.name}
                            onChange={(e) => updateDestination(index, 'name', e.target.value)}
                            placeholder="اسم الوجهة (مثال: فيسبوك)"
                          />
                        </div>
                        <div>
                          <Label>رابط RTMPS</Label>
                          <Input
                            value={dest.url}
                            onChange={(e) => updateDestination(index, 'url', e.target.value)}
                            placeholder="rtmps://..."
                          />
                        </div>
                        <div>
                          <Label>مفتاح البث</Label>
                          <Input
                            value={dest.key}
                            onChange={(e) => updateDestination(index, 'key', e.target.value)}
                            placeholder="مفتاح البث"
                            type="password"
                          />
                        </div>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>

              <Button onClick={saveConfig} disabled={loading} className="w-full">
                حفظ الإعدادات
              </Button>
            </CardContent>
          </Card>

          {/* Logs Card */}
          <Card>
            <CardHeader>
              <CardTitle>سجل العمليات</CardTitle>
              <CardDescription>
                تتبع حالة البث والأخطاء
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="bg-gray-900 text-green-400 p-4 rounded-lg h-96 overflow-y-auto font-mono text-sm">
                <pre className="whitespace-pre-wrap">{logs || 'لا توجد رسائل بعد...'}</pre>
              </div>
              <Button 
                onClick={() => setLogs('')} 
                variant="outline" 
                size="sm" 
                className="mt-2"
              >
                مسح السجل
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* Footer */}
        <div className="text-center py-4 text-gray-500">
          <p>نظام بث RTMPS متعدد المنصات - الإصدار 2.0</p>
        </div>
      </div>
    </div>
  )
}

export default App
