import { HashRouter, Route, Routes } from 'react-router-dom'
import Dashboard from './library/Dashboard'
import EditorPage from './editor/EditorPage'

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/play/:id" element={<EditorPage />} />
      </Routes>
    </HashRouter>
  )
}
