// Parameters that ArduPilot has renamed, so one page works across firmware
// versions.
//
// The Configure pages are written against settings, not spellings: "the
// vertical position gain" is `PSC_POSZ_P` on 4.6 and `PSC_D_POS_P` on 4.7.
// Hard-coding either one makes the page wrong on the other half of the
// aircraft out there -- which is exactly what happened: a 4.7 board showed
// eight fields reading "not on this flight controller" for parameters that
// were sitting right there under new names.
//
// So each line below is one setting and every spelling it has had. At runtime
// the first spelling the flight controller actually reports wins. That works
// in both directions, so a page may be written against either name.
//
// The names come from ArduPilot's own source (the `@Param:` blocks in
// AC_PosControl.cpp, AC_WPNav.cpp and ArduCopter/Parameters.cpp), not from
// guesswork.
const GROUPS = [
  // 4.7 renamed the position controller's axes: Z became D (down) and XY
  // became NE (north-east), and the gain moved to the end of the name.
  ['PSC_D_POS_P', 'PSC_POSZ_P'],
  ['PSC_D_VEL_P', 'PSC_VELZ_P'],
  ['PSC_D_VEL_I', 'PSC_VELZ_I'],
  ['PSC_D_VEL_D', 'PSC_VELZ_D'],
  ['PSC_D_VEL_FF', 'PSC_VELZ_FF'],
  ['PSC_D_VEL_IMAX', 'PSC_VELZ_IMAX'],
  ['PSC_D_VEL_FLTE', 'PSC_VELZ_FLTE'],
  ['PSC_D_VEL_FLTD', 'PSC_VELZ_FLTD'],
  ['PSC_D_ACC_P', 'PSC_ACCZ_P'],
  ['PSC_D_ACC_I', 'PSC_ACCZ_I'],
  ['PSC_D_ACC_D', 'PSC_ACCZ_D'],
  ['PSC_D_ACC_FF', 'PSC_ACCZ_FF'],
  ['PSC_D_ACC_IMAX', 'PSC_ACCZ_IMAX'],
  ['PSC_D_ACC_FLTE', 'PSC_ACCZ_FLTE'],
  ['PSC_D_ACC_FLTD', 'PSC_ACCZ_FLTD'],
  ['PSC_D_ACC_FLTT', 'PSC_ACCZ_FLTT'],
  ['PSC_D_ACC_SMAX', 'PSC_ACCZ_SMAX'],
  ['PSC_D_JERK', 'PSC_JERK_Z'],
  ['PSC_NE_POS_P', 'PSC_POSXY_P'],
  ['PSC_NE_VEL_P', 'PSC_VELXY_P'],
  ['PSC_NE_VEL_I', 'PSC_VELXY_I'],
  ['PSC_NE_VEL_D', 'PSC_VELXY_D'],
  ['PSC_NE_VEL_FF', 'PSC_VELXY_FF'],
  ['PSC_NE_VEL_IMAX', 'PSC_VELXY_IMAX'],
  ['PSC_NE_VEL_FLTE', 'PSC_VELXY_FLTE'],
  ['PSC_NE_VEL_FLTD', 'PSC_VELXY_FLTD'],
  ['PSC_NE_JERK', 'PSC_JERK_XY'],

  // Distances and speeds now carry their unit in the name, and changed unit
  // with it -- metres rather than centimetres. The value shown is whatever
  // the flight controller reports, with the unit from its own metadata, so
  // nothing here has to convert.
  ['RTL_ALT_M', 'RTL_ALT'],
  ['RTL_ALT_FINAL_M', 'RTL_ALT_FINAL'],
  ['RTL_SPEED_MS', 'RTL_SPEED'],
  ['RTL_CLIMB_MIN_M', 'RTL_CLIMB_MIN'],
  ['PILOT_SPD_UP', 'PILOT_SPEED_UP'],
  ['PILOT_SPD_DN', 'PILOT_SPEED_DN'],
  ['PILOT_ACC_Z', 'PILOT_ACCEL_Z'],
  ['PILOT_TKO_ALT_M', 'PILOT_TKOFF_ALT'],
  ['WPNAV_SPD', 'WPNAV_SPEED'],
  ['WPNAV_SPD_UP', 'WPNAV_SPEED_UP'],
  ['WPNAV_SPD_DN', 'WPNAV_SPEED_DN'],
  ['WPNAV_ACC', 'WPNAV_ACCEL'],
  ['WPNAV_ACC_Z', 'WPNAV_ACCEL_Z'],
  ['WPNAV_RADIUS_M', 'WPNAV_RADIUS'],

  // rangefinder limits went from centimetres to metres in 4.6
  ...[1, 2, 3, 4].flatMap((n) => [
    [`RNGFND${n}_MIN`, `RNGFND${n}_MIN_CM`],
    [`RNGFND${n}_MAX`, `RNGFND${n}_MAX_CM`],
  ]),

  // the first GPS gained an instance number in 4.5
  ['GPS1_TYPE', 'GPS_TYPE'],
  ['GPS1_GNSS_MODE', 'GPS_GNSS_MODE'],
]

const OF = new Map()
for (const g of GROUPS) for (const n of g) OF.set(n, g)

/**
 * Build a name resolver against one flight controller's table.
 *
 * `has(name)` says whether that aircraft reported a parameter. The resolver
 * returns the spelling this aircraft uses, or the name it was given when the
 * setting is genuinely absent — so an unknown parameter still reports itself
 * by the name the page asked for, rather than silently becoming another one.
 */
export function makeResolver(has) {
  const cache = new Map()
  return (name) => {
    if (!name) return name
    if (has(name)) return name
    const cached = cache.get(name)
    if (cached !== undefined) return cached
    const group = OF.get(name)
    const found = group ? group.find((n) => has(n)) : undefined
    const out = found || name
    cache.set(name, out)
    return out
  }
}

// Every spelling of a setting, for tests and for explaining a miss.
export const spellingsOf = (name) => OF.get(name) || [name]
