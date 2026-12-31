const raiz = document.documentElement
const le = (k) => { try { return localStorage.getItem(k) } catch { return null } }
const poe = (k, v) => { try { localStorage.setItem(k, v) } catch { /* navegador sem armazenamento */ } }
let fonte = Number(le('fonte')) || 0
const aplica = () => {
  raiz.dataset.fonte = fonte
  raiz.classList.toggle('contraste', le('contraste') === '1')
}
aplica()
document.querySelectorAll('[data-fonte]').forEach((b) => b.tagName === 'BUTTON' && b.addEventListener('click', () => {
  fonte = Math.max(-1, Math.min(3, fonte + Number(b.dataset.fonte))); poe('fonte', fonte); aplica()
}))
document.querySelectorAll('[data-contraste]').forEach((b) => {
  b.setAttribute('aria-pressed', raiz.classList.contains('contraste'))
  b.addEventListener('click', () => { const l = raiz.classList.toggle('contraste'); poe('contraste', l ? '1' : '0'); b.setAttribute('aria-pressed', l) })
})
raiz.classList.add('js')
document.querySelectorAll('select[data-envia]').forEach((s) => s.addEventListener('change', () => s.form.submit()))
document.querySelectorAll('[data-imprime]').forEach((b) => b.addEventListener('click', () => window.print()))
// Valor de cada barra ou ponto ao passar o mouse. Os mesmos valores estão nas tabelas da página.
const dica = document.createElement('div'); dica.className = 'dica'; dica.hidden = true; document.body.append(dica)
document.querySelectorAll('.grafico').forEach((g) => {
  g.addEventListener('pointermove', (e) => {
    const t = e.target.closest('[data-dica]'); dica.hidden = !t; if (!t) return
    dica.textContent = t.dataset.dica
    dica.style.left = Math.min(e.clientX + 14, innerWidth - dica.offsetWidth - 8) + 'px'; dica.style.top = e.clientY - 40 + 'px'
  })
  g.addEventListener('pointerleave', () => { dica.hidden = true })
})
document.querySelectorAll('.seletor nav').forEach((n) => { const a = n.querySelector('[aria-current]'), u = n.querySelector('ul'); if (a && u.scrollWidth > u.clientWidth) u.scrollLeft = a.offsetLeft - 20 })
