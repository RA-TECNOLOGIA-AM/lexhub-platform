import { describe, expect, it, vi } from 'vitest'
import { createSecretCodes, isTypingTarget } from './secretCode.ts'

const type = (feed: (k: string) => void, text: string) => [...text].forEach(feed)

describe('createSecretCodes', () => {
    it('dispara quando a palavra termina, no meio de outras letras, sem diferenciar maiúscula', () => {
        const on = vi.fn()
        const off = vi.fn()
        const feed = createSecretCodes({ hohoho: on, chega: off })
        type(feed, 'xyzhoHOho')
        expect(on).toHaveBeenCalledTimes(1)
        type(feed, 'CHEGA')
        expect(off).toHaveBeenCalledTimes(1)
    })

    it('ignora teclas que não são uma letra (Shift, Enter, setas) sem perder o que já foi digitado', () => {
        const on = vi.fn()
        const feed = createSecretCodes({ hohoho: on })
        for (const k of ['h', 'o', 'Shift', 'h', 'o', 'ArrowLeft', 'h', 'o']) feed(k)
        expect(on).toHaveBeenCalledTimes(1)
    })

    it('palavra incompleta ou errada não dispara; depois de disparar, recomeça do zero', () => {
        const on = vi.fn()
        const feed = createSecretCodes({ hohoho: on })
        type(feed, 'hohoh')
        expect(on).not.toHaveBeenCalled()
        type(feed, 'xhohoho')
        expect(on).toHaveBeenCalledTimes(1)
        type(feed, 'ho') // "ho" + o que sobrou não pode virar um segundo hohoho
        expect(on).toHaveBeenCalledTimes(1)
    })
})

describe('isTypingTarget', () => {
    it.each([
        [{ tagName: 'INPUT' }, true],
        [{ tagName: 'TEXTAREA' }, true],
        [{ tagName: 'SELECT' }, true],
        [{ tagName: 'DIV', isContentEditable: true }, true],
        [{ tagName: 'DIV', isContentEditable: false }, false],
        [{ tagName: 'BUTTON' }, false],
        [null, false],
    ])('%o → %s', (target, expected) => {
        expect(isTypingTarget(target as unknown as EventTarget | null)).toBe(expected)
    })
})
