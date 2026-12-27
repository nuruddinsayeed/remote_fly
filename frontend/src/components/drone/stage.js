// Where the drone is shown: a studio with soft lamps, and a floor with its
// shadow. In the Status tab it hovers over a compass rose, for a calibration it
// lies on a bench. The picture is drawn on a transparent canvas, so what is
// behind it is the panel of the page.
import {
  CanvasTexture, Color, DirectionalLight, DoubleSide, Group, Matrix4, Mesh, MeshBasicMaterial, NeutralToneMapping,
  PMREMGenerator, PerspectiveCamera, PlaneGeometry, SRGBColorSpace, Scene, ShadowMaterial, Vector3, VSMShadowMap,
  WebGLRenderer,
} from 'three'
import { bodyAxes } from '../../lib/rotations'
import { TOUCHES, buildDrone } from './model'

const D = Math.PI / 180
const FLOOR_R = 162
const DOWN = 27 * D              // how far the viewer looks down on it
// In mm. gap: what is between it and the floor; lift: how far above the middle
// of the picture it is; reach and side: what fits into the picture above and
// below its middle, and to the left and right.
const AIR = { gap: 14, lift: 26, reach: 118, side: 190 }
const BENCH = { gap: 0, lift: 24, reach: 177, side: 177 }

const THEMES = {
  dark: { room: '#46566a', ground: '#1c2632', lamp: 5, key: 1.9, exposure: 1.0, shadow: 0.4,
    line: 'rgba(128,160,196,', north: '#77bcee', text: '#8fa5bc', fill: ['rgba(48,70,98,0.42)', 'rgba(22,33,47,0.0)'] },
  light: { room: '#c9d6e4', ground: '#a9b7c6', lamp: 4.2, key: 2.4, exposure: 1.0, shadow: 0.2,
    line: 'rgba(70,98,128,', north: '#1d6da6', text: '#5b7088', fill: ['rgba(196,211,227,0.75)', 'rgba(226,235,244,0.0)'] },
}

/** What the drone reflects. */
function studio (renderer, t) {
  const room = new Scene()
  room.background = new Color(t.room)
  const lamp = (w, h, at, color, power) => {
    const p = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), side: DoubleSide }))
    p.position.set(...at)
    p.lookAt(0, 0, 0)
    room.add(p)
  }
  lamp(9, 5, [0, 8, -1.5], '#ffffff', t.lamp)
  lamp(1.6, 8, [-8, 2.6, -4], '#a9d6ff', t.lamp)
  lamp(1.6, 8, [8, 2.6, -4], '#fff0dd', t.lamp * 0.8)
  lamp(7, 1.4, [0, 3.2, 9], '#ffffff', t.lamp * 0.55)
  lamp(40, 40, [0, -7, 0], t.ground, 1)
  const maker = new PMREMGenerator(renderer)
  const { texture } = maker.fromScene(room, 0.035)
  maker.dispose()
  return texture
}

function picture (size, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const g = canvas.getContext('2d')
  g.translate(size / 2, size / 2)
  draw(g, size / 2)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 16
  return texture
}

const letter = (t, text, north) => picture(128, (g) => {
  g.fillStyle = north ? t.north : t.text
  g.font = '700 104px Inter, system-ui, "Segoe UI", sans-serif'
  g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillText(text, 0, 6)
})

/** The floor, with a mark every 5 degrees. */
const rose = (t) => picture(1024, (g, R) => {
  const glow = g.createRadialGradient(0, 0, 0, 0, 0, R)
  glow.addColorStop(0, t.fill[0]); glow.addColorStop(0.72, t.fill[0]); glow.addColorStop(1, t.fill[1])
  g.fillStyle = glow
  g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill()
  const circle = (r, a, w) => { g.strokeStyle = `${t.line}${a})`; g.lineWidth = w; g.beginPath(); g.arc(0, 0, r * R, 0, 7); g.stroke() }
  circle(0.3, 0.16, 2); circle(0.55, 0.16, 2); circle(0.8, 0.55, 3)
  for (let a = 0; a < 360; a += 5) {
    g.save()
    g.rotate(a * D)
    const [from, alpha, w] = a % 90 === 0 ? [0.735, 0.95, 5] : a % 30 === 0 ? [0.75, 0.75, 4] : a % 10 === 0 ? [0.77, 0.5, 3] : [0.785, 0.35, 2]
    g.strokeStyle = `${t.line}${alpha})`; g.lineWidth = w
    g.beginPath(); g.moveTo(0, -from * R); g.lineTo(0, -0.8 * R); g.stroke()
    if (a % 90 === 0) {
      g.strokeStyle = `${t.line}0.13)`; g.lineWidth = 2
      g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -0.73 * R); g.stroke()
    }
    g.restore()
  }
})

/** The bench: a grid that ends in nothing. */
const bench = (t) => picture(1024, (g, R) => {
  g.fillStyle = t.fill[0]
  g.fillRect(-R, -R, 2 * R, 2 * R)
  g.lineWidth = 2.5
  g.strokeStyle = `${t.line}0.4)`
  g.beginPath()
  for (let i = -4; i <= 4; i++) {
    const at = (i * R) / 4.5
    g.moveTo(at, -R); g.lineTo(at, R)
    g.moveTo(-R, at); g.lineTo(R, at)
  }
  g.stroke()
  const end = g.createRadialGradient(0, 0, 0.3 * R, 0, 0, 0.96 * R)
  end.addColorStop(0, '#000'); end.addColorStop(1, 'rgba(0,0,0,0)')
  g.globalCompositeOperation = 'destination-in'
  g.fillStyle = end
  g.fillRect(-R, -R, 2 * R, 2 * R)
})

/** null where the browser has no graphics card to draw with. */
export function createStage () {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true, failIfMajorPerformanceCaveat: true })
  if (!context) return null
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true })
  renderer.toneMapping = NeutralToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = VSMShadowMap

  const scene = new Scene()
  const camera = new PerspectiveCamera(24, 1, 100, 3000)
  camera.rotation.x = -DOWN
  const half = Math.tan((camera.fov / 2) * D)        // of the picture's height, at a distance of 1
  const drone = buildDrone()
  scene.add(drone.body)

  const key = new DirectionalLight('#ffffff', 2)
  key.castShadow = true
  key.shadow.mapSize.set(512, 512)
  Object.assign(key.shadow.camera, { left: -210, right: 210, top: 210, bottom: -210, near: 100, far: 900 })
  key.shadow.radius = 5.5
  key.shadow.blurSamples = 12
  key.shadow.bias = -0.0004
  key.shadow.normalBias = 1.5
  const fill = new DirectionalLight('#ffffff', 0)      // from where the viewer is
  fill.position.set(-0.3, 0.5, 1)
  scene.add(key, key.target, fill)

  const floor = new Group()
  const flat = (material, r) => {
    const p = new Mesh(new PlaneGeometry(2 * r, 2 * r).rotateX(-Math.PI / 2), material)
    floor.add(p)
    return p
  }
  const drawn = () => new MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false })
  const ground = flat(drawn(), FLOOR_R)
  const letters = [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([x, z]) => {
    const p = flat(drawn(), 0.085 * FLOOR_R)
    p.position.set(x * 0.9 * FLOOR_R, 0.2, z * 0.9 * FLOOR_R)
    return p
  })
  const show = (mesh, texture) => {
    mesh.material.map?.dispose()
    mesh.material.map = texture
    mesh.material.needsUpdate = true
  }
  const shade = flat(new ShadowMaterial({ depthWrite: false }), FLOOR_R * 1.4)
  shade.receiveShadow = true
  shade.position.y = 0.5
  shade.renderOrder = 1
  scene.add(floor)

  let rooms = {}
  let dressed                    // what it was last dressed with
  const place = new Matrix4()
  let turn = 0                   // how fast the props turn, 0 to 1
  const tip = new Vector3()

  // After the graphics card was gone for a moment (a driver that restarts, a
  // laptop that wakes up) three.js brings back everything but the reflections.
  canvas.addEventListener('webglcontextrestored', () => { rooms = {}; if (dressed) stage.dress(...dressed) })

  const stage = {
    canvas,
    dirty: true,                 // whether there is something new to draw

    /** Its colours, and the letters for north, east, south and west. Without
        them there is no compass rose, but the bench. */
    dress (theme, names = null) {
      const t = THEMES[theme] || THEMES.dark
      dressed = [theme, names]
      rooms[theme] ??= studio(renderer, t)
      scene.environment = rooms[theme]
      renderer.toneMappingExposure = t.exposure
      key.intensity = t.key
      key.position.set(...(names ? [-120, 560, -60] : [-45, 570, -20]))
      fill.intensity = names ? 0 : t.key * 0.7
      shade.material.opacity = t.shadow
      show(ground, names ? rose(t) : bench(t))
      letters.forEach((p, i) => { p.visible = !!names; if (names) show(p, letter(t, names[i], !i)) })
      drone.dress(theme)
      drone.park()
      stage.dirty = true
    },

    /** In pixels of the screen. */
    resize (w, h) {
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      stage.dirty = true
    },

    /** Draw it once. Angles in degrees; `view` is the heading the viewer
        faces; `still` for who wants no movement but the drone's own. */
    draw ({ roll, pitch, yaw = 0, view }, { armed = false, still = false, dt = 0 } = {}) {
      const lying = !dressed[1]
      const { gap, lift: above, reach, side } = lying ? BENCH : AIR
      const [right, up, back] = bodyAxes(roll, pitch, yaw - view)
      place.makeBasis(new Vector3(...right), new Vector3(...up), new Vector3(...back))
      drone.body.quaternion.setFromRotationMatrix(place)

      // However it is turned, the floor stays below its lowest point, and the
      // viewer steps back as far as it takes to see all of it.
      const [sin, cos] = [Math.sin(DOWN), Math.cos(DOWN)]
      const lift = lying ? above : above * Math.abs(up[1])
      let low = 0
      let away = Math.max(reach, side / camera.aspect) / half
      for (const { at, edge, soft } of TOUCHES) {
        const { x, y, z } = tip.set(...at).applyMatrix4(place)
        const wide = (a, b, c) => edge * Math.sqrt(Math.max(0, 1 - (a * up[0] + b * up[1] + c * up[2]) ** 2))      // of a prop, in this direction
        if (!(lying && soft)) low = Math.min(low, y - wide(0, 1, 0))
        const near = y * sin + z * cos
        const tall = Math.abs(y * cos - z * sin + lift) + wide(0, cos, -sin)
        const across = (Math.abs(x) + wide(1, 0, 0)) / camera.aspect
        away = Math.max(away, near + 1.09 * Math.max(tall, across) / half)
      }
      floor.position.y = low - gap
      floor.rotation.y = view * D
      letters.forEach((p) => { p.rotation.y = -view * D })        // they always face the viewer
      camera.position.set(0, sin * away - cos * lift, cos * away + sin * lift)

      if (lying) {
        turn = 0
        drone.park(Math.max(0, -up[1]))                 // on its back, it lies on its antennas
      }
      turn += ((armed ? 1 : 0) - turn) * (1 - Math.exp(-dt / 0.35))
      if (Math.abs((armed ? 1 : 0) - turn) < 0.004) turn = armed ? 1 : 0
      if (turn && !still) drone.motors.forEach((m) => { m.spin.rotation.y += m.way * turn * 13 * dt })
      drone.blur(turn)

      renderer.render(scene, camera)
      stage.dirty = still ? turn > 0 && turn < 1 : turn > 0      // the props turn by themselves
    },

    /** The drone lying on the bench, copied to a canvas of the page: there can
        be several of them at the same time. */
    lay (target, theme, attitude) {
      if (dressed?.[0] !== theme || dressed[1]) stage.dress(theme)
      const { width, height } = target
      if (canvas.width !== width || canvas.height !== height) stage.resize(width, height)
      stage.draw(attitude)
      const g = target.getContext('2d')
      g.clearRect(0, 0, width, height)
      g.drawImage(canvas, 0, 0)
    },
  }
  return stage
}
