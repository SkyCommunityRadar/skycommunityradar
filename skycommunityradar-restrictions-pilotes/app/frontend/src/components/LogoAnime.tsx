import { useId } from "react";
import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n";

/** Our logo (public/logo.png), redrawn so that it can move: the aircraft leaves through the top of the ring, comes back
 * from below behind the letters and settles; the colours of the ring turn once, a reflection crosses the letters. Then it
 * rests. It starts at rest, exactly like the picture, and stays still for those who asked for less movement (index.css). */
const PLANE = "M-2.9 -292L1.5 -292.3L5.5 -289.3L8.8 -283L11.6 -274L14.3 -258L15.2 -214L16.5 -210.2L25.5 -204.5L45.5 -193.9L46.7 -195L47.3 -203L50 -207L52.5 -208.3L56.5 -208.9L63.5 -207.2L66 -205L67.2 -202L67.4 -186L68.7 -183L92.5 -170.6L94.4 -171L96.5 -174L98.5 -175L102.5 -175.4L105.5 -174.7L108.5 -171.6L109.2 -165L110.5 -162.7L159.5 -140.3L161.9 -139L163 -137L161.5 -135.3L158.5 -135.4L110.5 -146L108.5 -145.3L106.6 -142L105.5 -141.6L103.8 -143L102.4 -147L100.5 -148.6L80.5 -152.5L79.2 -152L76.5 -148.2L75.5 -148L70.5 -154.7L52.5 -158.5L50.4 -158L48 -151L46.5 -149.9L45.2 -151L43 -159L41.5 -160.8L16.5 -166L15.1 -163L11.2 -131L14.1 -128L37.5 -113.5L39.5 -111L38.5 -109.7L36.5 -109.7L8.5 -115.6L6.1 -114L3.5 -107.2L1.6 -104L0.3 -104L-4.5 -113.9L-6.5 -115.4L-34.5 -109.3L-36.5 -109.2L-37.8 -110L-37.8 -111L-36.5 -112.6L-14.5 -126.6L-9.7 -131L-14.5 -162.6L-15.5 -165L-16.5 -165.4L-39.5 -160.8L-41.3 -159L-43.6 -151L-45.5 -149.5L-46.8 -151L-48.5 -157L-51.5 -157.9L-69.5 -154L-72.5 -149L-74.5 -147.5L-77.5 -151.6L-79.5 -152.2L-98.5 -148.1L-100.5 -146.9L-102.5 -143L-104.5 -141.5L-107.5 -145L-109.5 -145.4L-156.5 -134.7L-159.5 -134.6L-160.8 -136L-159.5 -138.4L-152.5 -142.1L-109.5 -161.8L-107.8 -164L-106.9 -171L-103.5 -174.5L-97.5 -174.8L-91.5 -170.4L-67.5 -182.8L-66.1 -186L-66 -202L-64.5 -205.2L-61.5 -207.6L-55.5 -208.7L-49.5 -206.9L-47.1 -204L-46.1 -195L-45.5 -193.7L-44.5 -193.5L-16 -210L-14.9 -213L-14.6 -248L-13.1 -265L-8.6 -284L-6.2 -289z";
const S = "M-105 -95L-82.5 -95.5L-59.5 -93.7L-42.5 -90.2L-29.5 -85.3L-17 -77L-13.1 -73L-9.7 -68L-5.9 -56L-6 -43L-15.5 0L-17.5 3.5L-83.5 4L-86.5 3.6L-87.6 1L-78.4 -39L-78.4 -45L-80.5 -50.6L-83.5 -53.4L-88.5 -55.5L-94.5 -56.3L-101.5 -55.6L-106.5 -54.3L-110.5 -52.1L-114.5 -48.5L-117.7 -44L-120.7 -37L-126.9 -10L-126.9 -3L-124.5 3.7L-118.4 10L-68.7 45L-47.5 62.5L-41.5 70L-37.3 79L-36.2 87L-36.4 97L-42 126L-49.2 151L-55.1 162L-63.5 172.5L-76.5 182.1L-85.5 186.6L-95.5 190.1L-117.5 195.3L-142.5 197.5L-167.5 197.3L-189.5 195.1L-202.5 192.3L-217.3 187L-227.5 180L-233 173L-236.2 162L-235.9 149L-230.7 123L-223.7 94L-222.5 92.1L-219.5 91.4L-162.5 91.4L-154.2 92L-153.2 94L-153.5 97L-163.1 143L-163.2 149L-162 153L-159.5 156.2L-155.5 158.6L-148.5 160.1L-141.5 160L-135.5 158.9L-129.5 156.5L-125.1 153L-121.4 148L-117.1 133L-113.1 112L-113.3 103L-116.3 95L-122.6 88L-173.5 51.2L-185.5 42.1L-193.5 35L-197.7 30L-200.8 24L-202.7 16L-203 7L-197.9 -17L-190.8 -41L-183.7 -56L-175.3 -67L-168 -74L-161.5 -78.6L-146.5 -86.3L-125.5 -92.2z";
const C = "M119.9 -97L142.5 -96.7L159.5 -94.7L177.5 -90.3L187.5 -86.1L197.5 -79.6L206.7 -70L211.6 -60L213.7 -49L213.1 -36L204.7 4L203.5 7.4L200.5 8.4L132.3 8L131.1 7L131.2 4L140.1 -39L140 -45L138.5 -49.2L135.5 -52.7L131.5 -54.9L125.5 -56.2L118.5 -56.1L113.5 -55L108.5 -52.7L103.9 -49L101 -45L96.8 -34L62.8 119L58 142L58.2 150L59.9 154L62.5 156.8L66.5 159L71.5 160.2L84.5 159.5L89.5 157.9L94.2 155L98.9 150L101.6 144L113.7 93L116.5 91.4L132.5 91.4L184.5 91.6L186.5 92.2L187.1 94L176.8 140L174 149L170.8 156L165.5 164.3L156.6 174L147.4 181L135.5 187.1L124.5 191.2L111.5 194.3L87.5 197.3L54.5 197.5L41.5 196.5L27.5 194.2L16.5 191.3L7.6 188L0.5 184.5L-6.5 179.6L-11.5 174.3L-14.9 169L-17.5 162L-18.6 155L-17.2 137L2.2 46L19.8 -33L27.4 -53L34 -63L41 -71L51.5 -79.1L62.5 -85.3L72.5 -89.2L87.5 -93.1L100.5 -95.4z";

export default function LogoAnime({ className }: { className?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  return (
    <span role="img" aria-label={tr("SkyCommunity")} className={cn("sc-logo block overflow-hidden rounded-full bg-white", className)} data-testid="login-logo-anime">
      <svg viewBox="-400 -400 800 800" className="absolute inset-0 h-full w-full" aria-hidden>
        <defs>
          <clipPath id={`${id}r`}><circle r="370" /></clipPath>
          <clipPath id={`${id}l`}><path d={S} /><path d={C} /></clipPath>
          <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#54B5F4" /><stop offset="1" stopColor="#489AE6" /></linearGradient>
          <linearGradient id={`${id}t`} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#78BEF5" stopOpacity="0" /><stop offset="0.12" stopColor="#78BEF5" stopOpacity="0.75" /><stop offset="1" stopColor="#78BEF5" stopOpacity="0" /></linearGradient>
          <linearGradient id={`${id}g`}><stop stopColor="#fff" stopOpacity="0" /><stop offset="0.5" stopColor="#fff" stopOpacity="0.5" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
        </defs>
        <g clipPath={`url(#${id}r)`}>
          <g className="sc-logo-plane">
            <g className="sc-logo-trail" fill={`url(#${id}t)`}><rect x="-61" y="-172" width="11" height="270" /><rect x="52" y="-172" width="11" height="270" /></g>
            <path d={PLANE} fill="#1F4291" />
          </g>
        </g>
        {/* a white edge round the letters: the aircraft passing behind has the same blue as the C */}
        <g stroke="#fff" strokeWidth="12" strokeLinejoin="round"><path d={S} fill="#fff" /><path d={C} fill="#fff" /></g>
        <path d={S} fill={`url(#${id}s)`} />
        <path d={C} fill="#1F4393" />
        <g clipPath={`url(#${id}l)`}><g transform="skewX(-12)"><rect className="sc-logo-gleam" x="-460" y="-110" width="130" height="320" fill={`url(#${id}g)`} /></g></g>
      </svg>
      <span className="sc-logo-ring absolute inset-0 rounded-full" aria-hidden />
    </span>
  );
}
