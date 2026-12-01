// Módulo: palavras secretas digitadas na tela (ex.: "hohoho" no Natal). Puro, testado em secretCode.test.ts.
// Guarda só as últimas letras (o tamanho da maior palavra); teclas que não são uma letra são ignoradas.

export function createSecretCodes(codes: Record<string, () => void>): (key: string) => void {
    const actions = new Map(Object.entries(codes).map(([word, run]) => [word.toLowerCase(), run]))
    const max = Math.max(...[...actions.keys()].map((w) => w.length))
    let typed = ''
    return (key) => {
        if (key.length !== 1 || !/\p{L}/u.test(key)) return
        typed = (typed + key.toLowerCase()).slice(-max)
        const hit = [...actions.keys()].find((w) => typed.endsWith(w))
        if (!hit) return
        typed = ''
        actions.get(hit)!()
    }
}

// Digitando num campo (busca, formulário, editor): a palavra secreta não vale ali.
export function isTypingTarget(target: EventTarget | null): boolean {
    const el = target as { tagName?: string; isContentEditable?: boolean } | null
    if (!el) return false
    return el.isContentEditable === true || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName ?? '')
}
