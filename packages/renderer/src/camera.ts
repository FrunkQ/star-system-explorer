// The camera's meter (one exposure model, Alex 9 Dec 2026: "auto covers up a lot of sins and we can always show things
// in their best light"). What every True view's auto-exposure reads: the light of a few looks over the picture, as a
// camera's reflected-light meter reads it, and the exposure that puts it at middle grey. Presentation only: it never
// changes a fact. ui-contract camera.ts holds the control's numbers (shutter steps, compensation, the words).
//
// Why a camera's meter, not the log-average the ground view used (Reinhard et al. 2002): a log-average counts a black
// sky as 1e-7 of daylight, so on an airless world at noon half the looks were "black" and the picture opened about a
// thousand times, blowing the ground to white and the sun's glare over the sky (Alex's Moon, 9 Dec 2026). A camera's
// meter averages linear light, weighted to the centre (ISO 2720's reflected-light meter, calibrated to about 18% grey),
// so a black sky beside sunlit ground costs about one stop, as it does in a real camera. A lamp's pool counts by its
// share of the frame (lights.ts `lampPoolLooks`), and auto opens as far as a camera can (AUTO_RANGE), so a dark night
// with no lamp still shows its starlit ground faintly.

/** One look the meter reads: its luminance in the view's own units and its weight (the centre counts more). */
export interface MeterLook {
  L: number;
  w: number;
}

/**
 * How far auto-exposure opens beyond the exposure for a sunlit scene: a camera's range from 1/4000 s at f/8, ISO 100
 * (EV100 18, a bright daylight scene) to 30 s at f/2.8, ISO 6400 (EV100 −7.9): 26 stops. Starlight on a moonless night
 * is about 27 stops under sunlight (3e-4 lux against 1e5 lux at 1 au), so at the limit starlit ground shows a stop or
 * two under middle grey, faint, as in a real camera's night shot. The eye's own range (night-sky.ts ADAPT_RANGE, 1e5)
 * still governs the views that model an eye rather than a camera.
 */
export const AUTO_RANGE = 2 ** 26;

/**
 * How far under middle grey auto draws the dimmest scene: the adapted key (ground-air.ts `adaptedKey`, Krawczyk et
 * al. 2005) lowers a dim scene's grey so night reads as night, but a camera's auto never gives a scene more than about
 * two stops of minus compensation (the night photographer's habit), so the key's fall is held at a quarter.
 */
export const AUTO_DIM_FLOOR = 0.25;

/**
 * The luminance the meter reads: the weighted mean of linear light (a reflected-light meter's reading). 0 for a black
 * frame.
 */
export function meterLuminance(looks: readonly MeterLook[]): number {
  let sum = 0;
  let total = 0;
  for (const l of looks) {
    if (!(l.w > 0) || !Number.isFinite(l.L)) continue;
    sum += Math.max(0, l.L) * l.w;
    total += l.w;
  }
  return total > 0 ? sum / total : 0;
}

/**
 * The centre weight of a look at (u, v) over the frame, each from −1 to 1: 2 at the middle falling to 1 at the
 * corners' circle and beyond (a centre-weighted meter's soft spot).
 */
export const centreWeight = (u: number, v: number): number => 1 + Math.max(0, 1 - (u * u + v * v) / 2);

export const CAMERA_REFS = [
  { what: "A reflected-light meter's calibration (K = 12.5, about 18% grey)", cite: "ISO 2720:1974, General purpose photographic exposure meters (photoelectric type), guide to product specification", url: "https://www.iso.org/standard/7690.html" },
  { what: "Exposure value and the saturation-based sensitivity (L_max = 78 N² / (S t q))", cite: "ISO 12232:2019, Photography, digital still cameras, determination of exposure index; Lagarde and de Rousiers 2014, Moving Frostbite to physically based rendering, SIGGRAPH course notes", url: "https://seblagarde.wordpress.com/2015/07/14/siggraph-2014-moving-frostbite-to-physically-based-rendering/" },
];
