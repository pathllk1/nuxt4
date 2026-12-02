<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'

const emit = defineEmits(['close'])

const searchQuery = ref('')
const searchResults = ref<any[]>([])
const showResults = ref(false)
const loading = ref(false)
const error = ref<string | null>(null)

const weatherData = ref<any>(null)
const cityName = ref('New Delhi, India')
const lastCoords = ref<{ lat: number; lon: number }>({ lat: 28.6139, lon: 77.2090 })
const tempUnit = ref<'C' | 'F'>('C')

let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null
let searchRequestId = 0
let weatherRequestId = 0

const WMO_ICONS: Record<number, { icon: string; label: string }> = {
  0: { icon: '☀️', label: 'Clear' },
  1: { icon: '🌤️', label: 'Mostly Clear' },
  2: { icon: '⛅', label: 'Partly Cloudy' },
  3: { icon: '☁️', label: 'Overcast' },
  45: { icon: '🌫️', label: 'Foggy' },
  48: { icon: '🌫️', label: 'Foggy' },
  51: { icon: '🌧️', label: 'Light Drizzle' },
  53: { icon: '🌧️', label: 'Moderate Drizzle' },
  55: { icon: '🌧️', label: 'Heavy Drizzle' },
  61: { icon: '🌧️', label: 'Slight Rain' },
  63: { icon: '🌧️', label: 'Moderate Rain' },
  65: { icon: '⛈️', label: 'Heavy Rain' },
  71: { icon: '❄️', label: 'Slight Snow' },
  73: { icon: '❄️', label: 'Moderate Snow' },
  75: { icon: '❄️', label: 'Heavy Snow' },
  77: { icon: '❄️', label: 'Snow Grains' },
  80: { icon: '🌧️', label: 'Slight Rain Showers' },
  81: { icon: '🌧️', label: 'Moderate Rain Showers' },
  82: { icon: '⛈️', label: 'Violent Rain Showers' },
  85: { icon: '❄️', label: 'Slight Snow Showers' },
  86: { icon: '❄️', label: 'Heavy Snow Showers' },
  95: { icon: '⛈️', label: 'Thunderstorm' },
  96: { icon: '⛈️', label: 'Thunderstorm with Hail' },
  99: { icon: '⛈️', label: 'Thunderstorm with Hail' }
}

const getWeatherIcon = (code: number, isDay = 1) => {
  if (code === 0 && isDay === 0) {
    return { icon: '🌙', label: 'Clear Night' }
  }
  return WMO_ICONS[code] || { icon: '🌡️', label: 'Unknown' }
}

const getWindDirection = (degrees: number) => {
  const directions = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']
  const index = Math.round(degrees / 22.5) % 16
  return directions[index]
}

const getAQIInfo = (val: number) => {
  if (val <= 50) return { label: 'Good', color: 'bg-emerald-500', textColor: 'text-emerald-600 dark:text-emerald-400' }
  if (val <= 100) return { label: 'Fair', color: 'bg-yellow-500', textColor: 'text-yellow-600 dark:text-yellow-400' }
  if (val <= 150) return { label: 'Moderate', color: 'bg-orange-500', textColor: 'text-orange-600 dark:text-orange-400' }
  if (val <= 200) return { label: 'Poor', color: 'bg-red-500', textColor: 'text-red-600 dark:text-red-400' }
  return { label: 'Very Poor', color: 'bg-purple-600', textColor: 'text-purple-600 dark:text-purple-400' }
}

const formatTemp = (celsius: number | undefined | null) => {
  const c = Number(celsius ?? 0)
  if (tempUnit.value === 'F') {
    return `${Math.round((c * 9) / 5 + 32)}°F`
  }
  return `${Math.round(c)}°C`
}

const dailyForecast = computed(() => {
  const daily = weatherData.value?.daily
  if (!daily || !Array.isArray(daily.time)) return []
  return daily.time.slice(0, 7).map((dateStr: string, idx: number) => {
    const parts = dateStr.split('-').map(Number)
    const d = parts.length === 3 ? new Date(parts[0]!, parts[1]! - 1, parts[2]!) : new Date(dateStr)
    const dayLabel = idx === 0
      ? 'Today'
      : d.toLocaleDateString('en-US', { weekday: 'short' })
    return {
      date: dateStr,
      dayLabel,
      code: daily.weather_code?.[idx] ?? 0,
      max: daily.temperature_2m_max?.[idx],
      min: daily.temperature_2m_min?.[idx]
    }
  })
})

const aqiValue = computed(() => {
  const aq = weatherData.value?.airQuality
  if (!aq) return null
  const val = aq.us_aqi ?? aq.european_aqi
  return typeof val === 'number' ? Math.round(val) : null
})

interface WeatherApiResponse {
  success: boolean
  data: any
  message?: string
}

const fetchWeather = async (lat: number, lon: number, name: string) => {
  const currentReqId = ++weatherRequestId
  loading.value = true
  error.value = null
  cityName.value = name
  lastCoords.value = { lat, lon }

  try {
    const result = await $fetch<WeatherApiResponse>('/api/tools/weather', {
      query: { latitude: lat, longitude: lon }
    })

    if (currentReqId !== weatherRequestId) return

    if (result && result.success) {
      weatherData.value = result.data
      localStorage.setItem(
        'global-tools-weather-last-city',
        JSON.stringify({ lat, lon, name })
      )
    } else {
      throw new Error(result?.message || 'Failed to fetch weather')
    }
  } catch (e: any) {
    if (currentReqId !== weatherRequestId) return
    error.value = e?.data?.statusMessage || e?.statusMessage || e?.message || 'Error fetching weather'
    console.error('Weather load error', e)
  } finally {
    if (currentReqId === weatherRequestId) {
      loading.value = false
    }
  }
}

const executeSearch = async (q: string) => {
  const reqId = ++searchRequestId
  try {
    const result = await $fetch<{ success: boolean; data: any }>('/api/tools/weather/geocode', {
      query: { query: q }
    })

    if (reqId !== searchRequestId) return

    if (result && result.success && Array.isArray(result.data?.results)) {
      searchResults.value = result.data.results.slice(0, 10)
      showResults.value = searchResults.value.length > 0
    } else {
      searchResults.value = []
      showResults.value = false
    }
  } catch (e) {
    if (reqId !== searchRequestId) return
    console.error('Geocoding error', e)
    searchResults.value = []
    showResults.value = false
  }
}

const triggerSearch = (immediate = false) => {
  if (searchDebounceTimer) {
    clearTimeout(searchDebounceTimer)
    searchDebounceTimer = null
  }

  const q = searchQuery.value.trim()
  if (!q) {
    searchRequestId++
    searchResults.value = []
    showResults.value = false
    return
  }

  if (immediate) {
    executeSearch(q)
  } else {
    searchDebounceTimer = setTimeout(() => {
      executeSearch(q)
    }, 300)
  }
}

const handleSelectLocation = async (loc: any) => {
  const label = loc.country ? `${loc.name}, ${loc.country}` : loc.name
  searchQuery.value = ''
  showResults.value = false
  searchResults.value = []
  await fetchWeather(loc.latitude, loc.longitude, label)
}

const handleInputBlur = () => {
  setTimeout(() => {
    showResults.value = false
  }, 250)
}

onMounted(async () => {
  try {
    const prefsRaw = localStorage.getItem('global-tools-preferences')
    if (prefsRaw) {
      const prefs = JSON.parse(prefsRaw)
      if (prefs?.defaultTempUnit === 'F' || prefs?.defaultTempUnit === 'C') {
        tempUnit.value = prefs.defaultTempUnit
      }
      const saved = localStorage.getItem('global-tools-weather-last-city')
      if (!saved && prefs?.defaultCity && typeof prefs?.defaultCityLat === 'number' && typeof prefs?.defaultCityLon === 'number') {
        await fetchWeather(prefs.defaultCityLat, prefs.defaultCityLon, prefs.defaultCity)
        return
      }
    }
  } catch {
    // Ignore malformed preferences
  }

  const saved = localStorage.getItem('global-tools-weather-last-city')
  if (saved) {
    try {
      const parsed = JSON.parse(saved)
      if (typeof parsed?.lat === 'number' && typeof parsed?.lon === 'number' && parsed?.name) {
        await fetchWeather(parsed.lat, parsed.lon, parsed.name)
        return
      }
    } catch {
      // Fall back to default city
    }
  }
  await fetchWeather(28.6139, 77.2090, 'New Delhi, India')
})

onUnmounted(() => {
  if (searchDebounceTimer) {
    clearTimeout(searchDebounceTimer)
  }
})
</script>

<template>
  <div class="fixed inset-0 flex items-center justify-center p-2 sm:p-4 bg-slate-950/40 dark:bg-slate-950/80 backdrop-blur-md" style="z-index: 100000;">
    <div
      class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl sm:rounded-3xl shadow-2xl w-full max-w-4xl h-[95vh] sm:h-auto sm:max-h-[85vh] overflow-hidden flex flex-col animate-in zoom-in-95 duration-200"
    >
      <!-- Header with Search -->
      <div class="border-b border-slate-200 dark:border-slate-800 p-4 sm:p-6 bg-slate-50/50 dark:bg-slate-950/40 shrink-0">
        <div class="flex justify-between items-center mb-4 gap-3">
          <div class="min-w-0">
            <p class="text-[10px] font-black text-indigo-500 uppercase tracking-widest">Weather Dashboard</p>
            <h2 class="text-xl sm:text-2xl font-black text-slate-900 dark:text-white mt-0.5 tracking-tight truncate">{{ cityName }}</h2>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <div class="flex p-0.5 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl">
              <button
                type="button"
                class="px-2.5 py-1 rounded-lg text-[10px] font-black transition cursor-pointer"
                :class="tempUnit === 'C' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-400'"
                @click="tempUnit = 'C'"
              >
                °C
              </button>
              <button
                type="button"
                class="px-2.5 py-1 rounded-lg text-[10px] font-black transition cursor-pointer"
                :class="tempUnit === 'F' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-400'"
                @click="tempUnit = 'F'"
              >
                °F
              </button>
            </div>
            <button
              type="button"
              class="w-10 h-10 flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white transition cursor-pointer shrink-0"
              @click="emit('close')"
            >
              ✕
            </button>
          </div>
        </div>

        <!-- Search input with results drop-down -->
        <div class="relative">
          <form @submit.prevent="triggerSearch(true)" class="flex gap-2">
            <input
              v-model="searchQuery"
              type="text"
              placeholder="Search location (e.g. London, Tokyo)..."
              class="flex-1 px-4 py-2.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 transition"
              autocomplete="off"
              @input="triggerSearch(false)"
              @focus="showResults = searchResults.length > 0"
              @blur="handleInputBlur"
            />
            <button
              type="submit"
              class="bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl text-xs px-5 transition cursor-pointer"
            >
              Search
            </button>
          </form>

          <!-- Autocomplete results dropdown -->
          <div
            v-if="showResults && searchResults.length > 0"
            class="absolute top-full left-0 right-0 mt-1 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl z-50 max-h-56 overflow-y-auto"
          >
            <button
              v-for="loc in searchResults"
              :key="loc.id"
              type="button"
              class="w-full text-left px-4 py-2.5 hover:bg-slate-100 dark:hover:bg-slate-800 border-b border-slate-100 dark:border-slate-900 last:border-b-0 transition flex flex-col gap-0.5 cursor-pointer"
              @mousedown="handleSelectLocation(loc)"
            >
              <span class="font-bold text-xs text-slate-900 dark:text-white">{{ loc.name }}</span>
              <span class="text-[10px] text-slate-500 dark:text-slate-400">{{ loc.admin1 ? `${loc.admin1}, ` : '' }}{{ loc.country }}</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Main Content Scroll Area -->
      <div class="flex-1 overflow-y-auto p-4 sm:p-6 bg-white dark:bg-slate-900 min-h-0">
        <div v-if="loading" class="flex flex-col items-center justify-center py-16 gap-3">
          <div class="inline-block w-8 h-8 border-2 border-indigo-500/20 border-t-indigo-500 rounded-full animate-spin"></div>
          <p class="text-xs font-bold text-slate-400">Fetching live conditions...</p>
        </div>

        <div v-else-if="error" class="bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-950/40 rounded-xl p-6 text-center text-rose-500 text-xs font-bold space-y-3">
          <p>⚠️ {{ error }}</p>
          <button
            type="button"
            class="px-4 py-2 bg-rose-100 dark:bg-rose-900 hover:bg-rose-200 text-rose-700 dark:text-rose-200 rounded-lg text-xs font-bold transition cursor-pointer"
            @click="fetchWeather(lastCoords.lat, lastCoords.lon, cityName)"
          >
            Retry
          </button>
        </div>

        <div v-else-if="weatherData" class="space-y-5">
          <!-- Current Weather Card -->
          <div class="bg-gradient-to-br from-indigo-700 to-indigo-900 rounded-3xl p-6 text-white shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <p class="text-[10px] font-black opacity-80 uppercase tracking-widest">Current Conditions</p>
              <h3 class="text-5xl font-black mt-2 font-mono tracking-tighter">{{ formatTemp(weatherData.current?.temperature_2m) }}</h3>
              <p class="text-sm font-bold opacity-90 mt-1 uppercase tracking-wider">
                {{ getWeatherIcon(weatherData.current?.weather_code || 0, weatherData.current?.is_day).label }}
              </p>
            </div>

            <!-- Icon -->
            <div class="text-6xl md:text-7xl">
              {{ getWeatherIcon(weatherData.current?.weather_code || 0, weatherData.current?.is_day).icon }}
            </div>

            <!-- Indicators -->
            <div class="grid grid-cols-2 gap-x-8 gap-y-3 bg-white/10 p-4 rounded-2xl border border-white/10 text-xs shrink-0">
              <div>
                <p class="opacity-70 text-[9px] font-black uppercase">Feels Like</p>
                <p class="font-mono font-bold mt-0.5 text-sm">{{ formatTemp(weatherData.current?.apparent_temperature) }}</p>
              </div>
              <div>
                <p class="opacity-70 text-[9px] font-black uppercase">Humidity</p>
                <p class="font-mono font-bold mt-0.5 text-sm">{{ weatherData.current?.relative_humidity_2m || 0 }}%</p>
              </div>
              <div>
                <p class="opacity-70 text-[9px] font-black uppercase">Wind Speed</p>
                <p class="font-mono font-bold mt-0.5 text-sm">{{ Math.round(weatherData.current?.wind_speed_10m || 0) }} km/h</p>
              </div>
              <div>
                <p class="opacity-70 text-[9px] font-black uppercase">Wind Dir</p>
                <p class="font-mono font-bold mt-0.5 text-sm">{{ getWindDirection(weatherData.current?.wind_direction_10m || 0) }}</p>
              </div>
            </div>
          </div>

          <!-- Air Quality Index -->
          <div
            v-if="aqiValue !== null"
            class="bg-slate-50 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4"
          >
            <div class="flex items-center gap-3">
              <span class="w-3 h-3 rounded-full" :class="getAQIInfo(aqiValue).color"></span>
              <div>
                <p class="text-[9px] font-black text-slate-400 uppercase tracking-widest">Air Quality Index (US AQI)</p>
                <div class="flex items-baseline gap-2 mt-0.5">
                  <span class="text-lg font-black text-slate-900 dark:text-white font-mono">{{ aqiValue }}</span>
                  <span class="text-xs font-black uppercase" :class="getAQIInfo(aqiValue).textColor">{{ getAQIInfo(aqiValue).label }}</span>
                </div>
              </div>
            </div>
            <div class="flex items-center gap-4 text-xs font-mono text-slate-600 dark:text-slate-400">
              <div v-if="weatherData.airQuality?.pm2_5 !== undefined">
                <span class="text-[9px] font-black uppercase text-slate-400 block">PM2.5</span>
                <span class="font-bold">{{ Math.round(weatherData.airQuality.pm2_5) }} µg/m³</span>
              </div>
              <div v-if="weatherData.airQuality?.pm10 !== undefined">
                <span class="text-[9px] font-black uppercase text-slate-400 block">PM10</span>
                <span class="font-bold">{{ Math.round(weatherData.airQuality.pm10) }} µg/m³</span>
              </div>
            </div>
          </div>

          <!-- 7-Day Forecast -->
          <div v-if="dailyForecast.length > 0" class="space-y-2.5">
            <p class="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">7-Day Forecast</p>
            <div class="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
              <div
                v-for="day in dailyForecast"
                :key="day.date"
                class="bg-slate-50 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 flex flex-col items-center text-center gap-1.5"
              >
                <span class="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-400">{{ day.dayLabel }}</span>
                <span class="text-2xl leading-none my-1">{{ getWeatherIcon(day.code).icon }}</span>
                <div class="text-xs font-mono font-black text-slate-900 dark:text-white">{{ formatTemp(day.max) }}</div>
                <div class="text-[10px] font-mono font-bold text-slate-400">{{ formatTemp(day.min) }}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
