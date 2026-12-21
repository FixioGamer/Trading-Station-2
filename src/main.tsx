import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import Intro from './Intro'
import StationAI from './StationAI'
import { ServerBanner } from './Extras'
import './Pro.css'
import './Theme.css'
import './Skin.css'
import './Dashboard.css'
import './Mobile.css'

const INTRO_KEY = 'ts-intro-seen';

function Root() {
  // L'intro s'affiche à chaque nouvelle ouverture du site (une fois par onglet).
  const [intro, setIntro] = useState(() => {
    try {
      return window.sessionStorage.getItem(INTRO_KEY) !== '1'
    } catch {
      return true
    }
  })

  return (
    <>
      <App />
      <StationAI />
      <ServerBanner />
      {intro && (
        <Intro
          onDone={() => {
            try {
              window.sessionStorage.setItem(INTRO_KEY, '1')
            } catch {
              // Facultatif.
            }
            setIntro(false)
          }}
        />
      )}
    </>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)