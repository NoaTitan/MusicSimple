import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHashHistory } from 'vue-router'
import App from './App.vue'
import MusicPage from './MusicPage.vue'
import NowPlayingPage from './NowPlayingPage.vue'
import './style.css'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/daily' },
    { path: '/daily', name: 'daily', component: MusicPage },
    { path: '/favorites', name: 'favorites', component: MusicPage },
    { path: '/search', name: 'search', component: MusicPage },
    { path: '/playlist/:id', name: 'playlist', component: MusicPage },
    { path: '/now-playing', name: 'now-playing', component: NowPlayingPage },
    { path: '/:pathMatch(.*)*', redirect: '/daily' },
  ],
})
createApp(App).use(createPinia()).use(router).mount('#app')
