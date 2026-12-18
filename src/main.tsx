import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { loadProjects } from './projects'

import { PRODUCTS } from './lib/catalogue'
import { preloadTilePhotos } from './three/textures'

// local files, ~1 s at most; keeps every 3D render consistent with the tile photos
Promise.all([preloadTilePhotos(PRODUCTS.flatMap(p => (p.visual.texture ? [p.visual.texture] : []))), loadProjects()])
  .then(() => createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>))
