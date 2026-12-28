// The app's logo: a drone on its landing legs, with a camera below and the GPS
// on its mast. The same drawing is the Android app's icon
// (mobile/android/app/src/main/res/drawable/), the website's icons
// (public-web/icon-*.png) and, simpler, the one on the browser's tab (index.html).
export default function Logo ({ size = 36 }) {
  return (
    <svg width={size} height={size} viewBox="18 18 72 72" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <linearGradient id="logo-sky" x1="0" y1="0" x2="0" y2="1">
        <stop stopColor="#3f9bdd" />
        <stop offset="1" stopColor="#1f6ca8" />
      </linearGradient>
      <rect x="18" y="18" width="72" height="72" rx="19" fill="url(#logo-sky)" />
      <path d="M25.5 44H48M60 44h22.5" stroke="#d3ebfb" strokeWidth="2.8" />
      <g stroke="#fff">
        <path d="M54 47.5v-7" strokeWidth="2" />
        <path d="M51.2 39h5.6M37 51h34" strokeWidth="3.2" />
        <path d="M37 45.5v4.7M71 45.5v4.7" strokeWidth="4.8" />
        <path d="M47.3 56l-5.8 14.8M60.7 56l5.8 14.8" strokeWidth="2.6" />
        <path d="M36.6 71.3h9.8M61.6 71.3h9.8" strokeWidth="3" />
      </g>
      <path fill="#fff" d="M47.5 45.8h13q2.8 0 3.3 2.7l.9 4.5q.5 3.6-3 3.6H46.3q-3.5 0-3-3.6l.9-4.5q.5-2.7 3.3-2.7z" />
      <path fill="#fff" fillRule="evenodd" d="M49 58.1h10v4a5 5 0 0 1-10 0zM54 60a2.3 2.3 0 1 0 0 4.6a2.3 2.3 0 0 0 0-4.6z" />
    </svg>
  )
}
