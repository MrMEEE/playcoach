import { HashRouter, Route, Routes } from 'react-router-dom'
import Dashboard from './library/Dashboard'
import EditorPage from './editor/EditorPage'
import PlaybookPage from './library/PlaybookPage'
import SharedViewer from './shared/SharedViewer'
import VerifyPage from './library/VerifyPage'
import ResetPage from './library/ResetPage'

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/play/:id" element={<EditorPage />} />
        <Route path="/playbook/:id" element={<PlaybookPage />} />
        <Route path="/s/:slug" element={<SharedViewer />} />
        <Route path="/verify/:token" element={<VerifyPage />} />
        <Route path="/reset/:token" element={<ResetPage />} />
      </Routes>
    </HashRouter>
  )
}
