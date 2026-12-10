/** A mouse (PC) rather than a touchscreen: only then does a field get the cursor by itself,
 *  so a phone's keyboard doesn't pop up over the screen. */
export const hasMouse = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches
