import { shell } from './shell'

/** Give the operator a file: a download in a browser. The app asks where to
    save it, and the promise ends when it is there. */
export async function saveFile (name, content) {
  if (shell) return shell.saveFile(name, content)
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([content]))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
}
