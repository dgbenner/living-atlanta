/**
 * Published Living cities, listed in the toolbar's city menu. Add a city here after you deploy it:
 * one line with its id, display name and public URL. Order is the order shown.
 */
/** The landing page listing every published city; the city menu links "home" here. */
export const HOME = 'https://dgbenner.github.io/living-atlanta/';
export const CITIES: { id: string; name: string; url: string }[] = [
  { id: 'atlanta', name: 'Atlanta', url: 'https://living-atlanta.fly.dev' },
  { id: 'msp', name: 'Minneapolis–St. Paul', url: 'https://living-msp.fly.dev' },
];
