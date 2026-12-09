/** Scrolls to the hero waitlist form and focuses its email field. */
export function scrollToSignup(): void {
  const formElement = document.getElementById('hero-form-container');
  if (!formElement) return;
  formElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const emailInput = document.getElementById('hero-email-input') as HTMLInputElement | null;
  // Wait for the smooth scroll to finish before moving focus.
  if (emailInput) setTimeout(() => emailInput.focus(), 800);
}
