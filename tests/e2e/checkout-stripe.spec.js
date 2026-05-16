// ============================================================
// PULSE - Test E2E: Flujo Stripe (Internacional)
// CRÍTICO #2: Stripe debe funcionar antes del deploy
// ============================================================
const { test, expect } = require('@playwright/test');

test.describe('💳 Checkout Stripe - Flujo Internacional', () => {

    test('✅ Completar datos de facturación y ver formulario Stripe', async ({ page }) => {
        // 1. Agregar producto y navegar al checkout
        await page.goto('/catalog.html');
        await page.locator('.btn-add').first().click();
        await page.waitForTimeout(500);
        await page.goto('/checkout.html');
        await expect(page).toHaveURL(/checkout.html/);

        // 2. Seleccionar tab Stripe
        await page.locator('text=Tarjeta Internacional').click();
        await page.waitForTimeout(500);

        // 3. Completar datos de facturación
        const nameInput = page.locator('input[placeholder*="nombre" i], input[placeholder*="titular" i]').first();
        if (await nameInput.isVisible()) {
            await nameInput.fill('Juan Pérez');
        }

        const emailInput = page.locator('input[type="email"]').first();
        if (await emailInput.isVisible()) {
            await emailInput.fill('juan@ejemplo.com');
        }

        const addressInput = page.locator('input[placeholder*="dirección" i], input[placeholder*="calle" i]').first();
        if (await addressInput.isVisible()) {
            await addressInput.fill('Av. Principal 123');
        }

        const cityInput = page.locator('input[placeholder*="ciudad" i]').first();
        if (await cityInput.isVisible()) {
            await cityInput.fill('Caracas');
        }

        // 4. Verificar que el contenedor de Stripe Elements existe
        const cardElement = page.locator('#card-element, div[class*="Stripe"], div[id*="card"]').first();
        await expect(cardElement).toBeVisible({ timeout: 5000 });

        // 5. Verificar badges de seguridad
        await expect(page.locator('text=SSL').or(page.locator('text=Stripe'))).toBeVisible();

        // 6. Verificar botón de pago
        const payButton = page.locator('button:has-text("Pagar"), button:has-text("Pago")').first();
        await expect(payButton).toBeVisible();
    });

    test('✅ Verificar que los métodos Apple Pay y Google Pay están presentes', async ({ page }) => {
        await page.goto('/checkout.html');
        await page.locator('text=Tarjeta Internacional').click();
        await page.waitForTimeout(500);

        await expect(page.locator('text=Apple').or(page.locator('text=Google'))).toBeVisible();
    });
});
