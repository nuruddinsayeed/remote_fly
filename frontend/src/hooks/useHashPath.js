import { useEffect, useState } from 'react'

// The parts of the address after the tab, e.g. #setup/camera/3-5in gives
// ['camera', '3-5in']. Pages inside a tab use it so the browser's Back
// button leaves them.
const read = () => window.location.hash.replace('#', '').split('/').slice(1).map(decodeURIComponent)

export default function useHashPath() {
  const [path, setPath] = useState(read)
  useEffect(() => {
    const on = () => setPath(read())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return path
}
