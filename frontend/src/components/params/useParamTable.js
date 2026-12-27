import { useCallback, useEffect, useState } from 'react'
import { api } from '../../api/client'
import { useDrone } from '../../context/DroneContext'
import { tr } from '../../i18n'

const NONE = []

/**
 * The parameter table, for the pages that show or use it.
 *
 * It is fetched whenever a read has ended, however that went. While one is
 * running the table from before stays where it is, and one that is only half
 * there is never handed out. `coming`: a new one is being read, or is about
 * to be.
 */
export function useParamTable () {
  const { paramRead, telemetry, notify } = useDrone()
  const [table, setTable] = useState(null)
  const reading = paramRead?.status === 'reading'

  const load = useCallback(async () => {
    try {
      const t = await api.params()
      if (t.progress.status !== 'reading') setTable(t)
    } catch (e) { notify(tr('Parameters: {why}', { why: e.message }), 'error', 8000) }
  }, [notify])
  useEffect(() => { if (!reading) load() }, [reading, paramRead?.finished, load])

  const coming = reading || (!!paramRead?.due && !telemetry?.armed)
  return { table, params: table?.params || NONE, reading, coming, load }
}
