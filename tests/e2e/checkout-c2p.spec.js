// ============================================================
// PULSE - Test E2E: Flujo PagoMóvil C2P (Venezuela)
// CRÍTICO #1: Flujo C2P completo antes del deploy
// ============================================================
const { test, expect } = require('@playwright/test');

test.describe('💳 Checkout C2P - Flujo Completo', () => {

    test('✅ Flujo exitoso: agregar producto → carrito → checkout C2P → pago OK', async ({ page }) => {
        // 1. Ir al catálogo
        await page.goto('/catalog.html');
        await expect(page).toHaveTitle(/Catálogo/);

        // 2. Agregar producto al carrito
        const addButton = page.locator('.btn-add').first();
        await addButton.click();

        // 3. Verificar badge se actualiza
        const badge = page.locator('.badge');
        await expect(badge).toHaveText('1', { timeout: 3000 });

        // 4. Ir al carrito
        await page.goto('/cart.html');
        await expect(page.locator('h1')).toContainText('Carrito');

        // 5. Proceder al pago
        await page.locator('text=Proceder al pago').click();

        // 6. En checkout, verificar que estamos en la página
        await expect(page).toHaveURL(/checkout.html/);

        // 7. Seleccionar tab PagoMóvil
        await page.locator('text=PagoMóvil Venezuela').click();

        // 8. PASO 1: Completar datos
        await page.waitForTimeout(500);

        // Seleccionar banco (primer banco disponible)
        const bankSelect = page.locator('select').first();
        if (await bankSelect.isVisible()) {
            await bankSelect.selectOption({ index: 1 });
        }

        // Ingresar cédula
        const cedulaInput = page.locator('input[placeholder*="cédula" i], input[placeholder*="V-" i]').first();
        if (await cedulaInput.isVisible()) {
            await cedulaInput.fill('V12345678');
        }

        // Ingresar teléfono
        const phoneInput = page.locator('input[placeholder*="teléfono" i], input[placeholder*="0412" i]').first();
        if (await phoneInput.isVisible()) {
            await phoneInput.fill('04121234567');
        }

        // Click continuar / siguiente paso
        const nextBtn = page.locator('button:has-text("Continuar"), button:has-text("Siguiente")').first();
        if (await nextBtn.isVisible()) {
            await nextBtn.click();
        }

        // 9. PASO 2: Verificar instrucción OTP
        await page.waitForTimeout(500);
        await expect(page.locator('text=OTP').first().or(page.locator('text=clave')).first()).toBeVisible();

        // Ingresar OTP (6 dígitos)
        const otpInput = page.locator('input[maxlength="6"], input[placeholder*="OTP" i], input[placeholder*="clave" i]').first();
        if (await otpInput.isVisible()) {
            await otpInput.fill('123456');
        }

        // Click confirmar
        const confirmBtn = page.locator('button:has-text("Confirmar"), button:has-text("Pagar")').first();
        if (await confirmBtn.isVisible()) {
            await confirmBtn.click();
        }

        // 10. Verificar pantalla de éxito
        await page.waitForTimeout(2000);
        const successText = page.locator('text=exitoso, text=Éxito, text=referencia, text=recibido').first();
        await expect(successText).toBeVisible({ timeout: 10000 });
    });

    test('❌ Flujo con error: OTP incorrecta muestra mensaje de error', async ({ page }) => {
        // Navegar directo a checkout con datos precargados
        await page.goto('/checkout.html');
        await page.locator('text=PagoMóvil Venezuela').click();
        await page.waitForTimeout(500);

        // Si existe paso 1, llenar rápido
        const cedulaInput = page.locator('input[placeholder*="cédula" i]').first();
        if (await cedulaInput.isVisible()) {
            await cedulaInput.fill('V12345678');
            const phoneInput = page.locator('input[placeholder*="teléfono" i]').first();
            if (await phoneInput.isVisible()) await phoneInput.fill('04121234567');
            const nextBtn = page.locator('button:has-text("Continuar")').first();
            if (await nextBtn.isVisible()) await nextBtn.click();
            await page.waitForTimeout(300);
        }

        // Ingresar OTP inválida
        const otpInput = page.locator('input[maxlength="6"], input[placeholder*="OTP" i]').first();
        if (await otpInput.isVisible()) {
            await otpInput.fill('000000');
        }

        const confirmBtn = page.locator('button:has-text("Confirmar")').first();
        if (await confirmBtn.isVisible()) {
            await confirmBtn.click();
        }

        // Verificar mensaje de error
        await page.waitForTimeout(2000);
        const errorText = page.locator('text=error, text=Error, text=inválida, text=incorrecta').first();
        await expect(errorText).toBeVisible({ timeout: 8000 });
    });
});
