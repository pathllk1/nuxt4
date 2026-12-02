<script setup lang="ts">
import { ref, onMounted } from 'vue'

const emit = defineEmits(['close'])

interface NewsItem {
  title: string
  link: string
  source: string
  pubDate: string
  imageUrl?: string
  imageBroken?: boolean
}

const lang = ref<'hi' | 'bn'>('hi')
const topic = ref<'business' | 'politics'>('business')
const items = ref<NewsItem[]>([])
const loading = ref(false)
const error = ref<string | null>(null)
const lastUpdated = ref<string | null>(null)
let fetchRequestId = 0

const isSafeHttpUrl = (url?: string) => {
  if (!url) return false
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

const markImageBroken = (item: NewsItem) => {
  item.imageBroken = true
}

const getSourceInitials = (source: string) => {
  const words = (source || 'News').trim().split(/\s+/).filter(Boolean)
  if (words.length >= 2) {
    return `${words[0]![0] || ''}${words[1]![0] || ''}`.toUpperCase()
  }
  return (source || 'NW').slice(0, 2).toUpperCase()
}

const timeAgo = (dateString: string) => {
  if (!dateString) return ''
  const now = new Date()
  const past = new Date(dateString)
  if (isNaN(past.getTime())) return ''
  const diffInMs = Math.max(0, now.getTime() - past.getTime())
  const diffInMinutes = Math.floor(diffInMs / (1000 * 60))
  const diffInHours = Math.floor(diffInMs / (1000 * 60 * 60))
  const diffInDays = Math.floor(diffInMs / (1000 * 60 * 60 * 24))

  if (diffInMinutes < 1) return 'Just now'
  if (diffInMinutes < 60) return `${diffInMinutes}m ago`
  if (diffInHours < 24) return `${diffInHours}h ago`
  return `${diffInDays}d ago`
}

const formatPubDateTime = (dateString: string) => {
  if (!dateString) return ''
  const dt = new Date(dateString)
  if (isNaN(dt.getTime())) return ''
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  }).format(dt)
}

const loadPreferences = () => {
  try {
    const raw = localStorage.getItem('global-tools-preferences')
    if (!raw) return
    const prefs = JSON.parse(raw)
    if (prefs?.defaultNewsLang === 'hi' || prefs?.defaultNewsLang === 'bn') {
      lang.value = prefs.defaultNewsLang
    }
    if (prefs?.defaultNewsTopic === 'business' || prefs?.defaultNewsTopic === 'politics') {
      topic.value = prefs.defaultNewsTopic
    }
  } catch {
    // Ignore malformed preferences
  }
}

const fetchNews = async () => {
  const currentReqId = ++fetchRequestId
  loading.value = true
  error.value = null

  try {
    const result = await $fetch<{ success: boolean; data: NewsItem[]; timestamp?: string }>('/api/tools/news', {
      query: { lang: lang.value, topic: topic.value }
    })

    if (currentReqId !== fetchRequestId) return

    if (result && result.success && Array.isArray(result.data)) {
      items.value = result.data
        .filter(item => isSafeHttpUrl(item.link))
        .map(item => ({ ...item, imageBroken: false }))
      lastUpdated.value = result.timestamp || new Date().toISOString()
    } else {
      throw new Error('Failed to fetch news feed')
    }
  } catch (e: any) {
    if (currentReqId !== fetchRequestId) return
    error.value = e?.data?.statusMessage || e?.statusMessage || e?.message || 'News fetch failed'
    console.error('News load error', e)
  } finally {
    if (currentReqId === fetchRequestId) {
      loading.value = false
    }
  }
}

const changeLang = (newLang: 'hi' | 'bn') => {
  if (lang.value === newLang && items.value.length > 0) return
  lang.value = newLang
  fetchNews()
}

const changeTopic = (newTopic: 'business' | 'politics') => {
  if (topic.value === newTopic && items.value.length > 0) return
  topic.value = newTopic
  fetchNews()
}

onMounted(() => {
  loadPreferences()
  fetchNews()
})
</script>

<template>
  <div class="fixed inset-0 flex items-center justify-center p-2 sm:p-4 bg-slate-950/40 dark:bg-slate-950/80 backdrop-blur-md" style="z-index: 100000;">
    <div
      class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl sm:rounded-3xl shadow-2xl w-full max-w-6xl h-[95vh] sm:h-auto sm:max-h-[88vh] overflow-hidden flex flex-col animate-in zoom-in-95 duration-200"
    >
      <!-- Header / Tabs section -->
      <div class="border-b border-slate-200 dark:border-slate-800 p-4 sm:p-6 bg-slate-50/50 dark:bg-slate-950/40 shrink-0">
        <div class="flex justify-between items-start mb-4 sm:mb-6">
          <div>
            <div class="flex items-center gap-2 mb-1">
              <span class="h-2 w-2 rounded-full bg-red-500 animate-pulse"></span>
              <p class="text-[9px] font-black text-indigo-500 dark:text-indigo-400 uppercase tracking-[0.2em]">Real-time News Feed</p>
            </div>
            <h2 class="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">Daily Updates</h2>
            <p v-if="lastUpdated" class="text-[9px] font-bold text-slate-400 dark:text-slate-500 mt-1 font-mono">
              Last updated: {{ new Date(lastUpdated).toLocaleTimeString() }}
            </p>
          </div>
          <button
            type="button"
            class="w-10 h-10 flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white transition cursor-pointer"
            @click="emit('close')"
          >
            ✕
          </button>
        </div>

        <div class="space-y-3">
          <div class="flex items-center justify-between gap-4">
            <!-- Language Selection -->
            <div class="flex p-0.5 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800/80 rounded-xl">
              <button
                type="button"
                class="px-4 py-1.5 rounded-lg text-xs font-black transition cursor-pointer"
                :class="[lang === 'hi' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white']"
                @click="changeLang('hi')"
              >
                हिंदी
              </button>
              <button
                type="button"
                class="px-4 py-1.5 rounded-lg text-xs font-black transition cursor-pointer"
                :class="[lang === 'bn' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white']"
                @click="changeLang('bn')"
              >
                বাংলা
              </button>
            </div>

            <!-- Refresh Button -->
            <button
              type="button"
              class="p-2 text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition cursor-pointer"
              title="Refresh Feed"
              :class="[loading ? 'animate-spin' : '']"
              @click="fetchNews"
            >
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
            </button>
          </div>

          <!-- Topic Selection -->
          <div class="flex p-0.5 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800/80 rounded-xl w-fit">
            <button
              type="button"
              class="px-4 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider transition cursor-pointer"
              :class="[topic === 'business' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-slate-400']"
              @click="changeTopic('business')"
            >
              Business
            </button>
            <button
              type="button"
              class="px-4 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider transition cursor-pointer"
              :class="[topic === 'politics' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-slate-400']"
              @click="changeTopic('politics')"
            >
              Politics
            </button>
          </div>
        </div>
      </div>

      <!-- Feed Container -->
      <div class="flex-1 overflow-y-auto p-4 sm:p-6 bg-white dark:bg-slate-900 min-h-0">
        <div v-if="loading" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div v-for="i in 6" :key="i" class="h-64 bg-slate-100 dark:bg-slate-800/30 border border-slate-200 dark:border-slate-800/40 rounded-2xl animate-pulse"></div>
        </div>

        <div v-else-if="error" class="bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-950/40 rounded-xl p-8 text-center">
          <p class="text-rose-600 dark:text-rose-500 font-bold mb-2">Failed to load news</p>
          <p class="text-xs text-slate-500 dark:text-slate-400">{{ error }}</p>
          <button type="button" class="mt-4 px-4 py-2 bg-rose-100 dark:bg-rose-900 hover:bg-rose-200 dark:hover:bg-rose-800 text-rose-700 dark:text-rose-200 rounded-lg text-xs font-bold transition cursor-pointer" @click="fetchNews">Retry</button>
        </div>

        <div v-else-if="items.length === 0" class="py-12 text-center text-slate-500 dark:text-slate-400">
          <p class="font-bold">No news articles found for today.</p>
        </div>

        <div v-else class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <a
            v-for="(item, idx) in items"
            :key="idx"
            :href="item.link"
            target="_blank"
            rel="noopener noreferrer"
            class="group block bg-slate-50 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800 hover:border-indigo-400/70 hover:-translate-y-0.5 hover:shadow-lg dark:hover:shadow-indigo-950/20 rounded-2xl overflow-hidden transition-[transform,border-color,box-shadow] duration-200 ease-out"
          >
            <div class="flex flex-col h-full">
              <!-- Premium Card Media Header -->
              <div
                v-if="item.imageUrl && !item.imageBroken && isSafeHttpUrl(item.imageUrl)"
                class="relative h-44 overflow-hidden bg-slate-200 dark:bg-slate-950"
              >
                <img
                  :src="item.imageUrl"
                  :alt="item.title"
                  referrerpolicy="no-referrer"
                  class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 ease-out"
                  loading="lazy"
                  @error="markImageBroken(item)"
                />
                <div class="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/15 to-transparent"></div>
                <div class="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
                  <span class="px-2.5 py-1 bg-white/90 dark:bg-slate-900/90 backdrop-blur-sm text-slate-900 dark:text-white text-[9px] font-black uppercase rounded-lg tracking-wider shadow-xs truncate max-w-[68%]">
                    {{ item.source }}
                  </span>
                  <span class="px-2 py-0.5 bg-slate-950/65 backdrop-blur-sm text-white text-[9px] font-bold font-mono rounded-md shrink-0">
                    {{ timeAgo(item.pubDate) }}
                  </span>
                </div>
              </div>

              <!-- Editorial Fallback Header (when no thumbnail is available) -->
              <div
                v-else
                class="relative h-24 overflow-hidden bg-gradient-to-br from-slate-800 via-indigo-900 to-slate-900 px-4 py-3 flex flex-col justify-between"
              >
                <div class="flex items-center justify-between gap-2">
                  <span class="w-7 h-7 rounded-lg bg-white/15 border border-white/20 text-white text-[10px] font-black flex items-center justify-center tracking-wider">
                    {{ getSourceInitials(item.source) }}
                  </span>
                  <span class="px-2 py-0.5 bg-white/15 text-indigo-100 text-[9px] font-black uppercase tracking-widest rounded-md">
                    {{ topic }}
                  </span>
                </div>
                <div class="flex items-center justify-between gap-2">
                  <span class="text-white/95 text-[10px] font-black uppercase tracking-wider truncate max-w-[68%]">
                    {{ item.source }}
                  </span>
                  <span class="text-indigo-200 text-[9px] font-bold font-mono shrink-0">
                    {{ timeAgo(item.pubDate) }}
                  </span>
                </div>
              </div>

              <!-- Headline Body -->
              <div class="p-4 flex flex-col flex-1 gap-3">
                <h3 class="text-xs sm:text-[13px] font-black text-slate-900 dark:text-white group-hover:text-indigo-600 transition-colors duration-200 ease-out leading-snug line-clamp-3">
                  {{ item.title }}
                </h3>
                <div class="mt-auto pt-2.5 flex items-center justify-between gap-2 border-t border-slate-200/70 dark:border-slate-800/70">
                  <span
                    class="text-[10px] font-bold text-slate-500 dark:text-slate-400 font-mono truncate"
                    :title="item.pubDate"
                  >
                    {{ formatPubDateTime(item.pubDate) || item.source }}
                  </span>
                  <span class="flex items-center gap-1 text-[9px] font-black text-indigo-600 dark:text-indigo-400 group-hover:translate-x-0.5 transition-transform uppercase tracking-widest shrink-0">
                    Read Article <span>→</span>
                  </span>
                </div>
              </div>
            </div>
          </a>
        </div>
      </div>

      <!-- Footer -->
      <div class="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 text-center shrink-0">
        <p class="text-[9px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest flex items-center justify-center gap-1">
          Powered by Google News RSS 🌍
        </p>
      </div>
    </div>
  </div>
</template>
