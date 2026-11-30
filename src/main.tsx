import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { RevealPage } from './components/RevealPage'
import { DistributorPage } from './components/DistributorPage'

const revealMatch = window.location.pathname.match(/^\/reveal\/([^/]+)$/)
const distributor = window.location.pathname === '/distribute'
createRoot(document.getElementById('root')!).render(<StrictMode>{revealMatch ? <RevealPage token={decodeURIComponent(revealMatch[1])} /> : distributor ? <DistributorPage /> : <App />}</StrictMode>)
