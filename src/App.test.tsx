import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { App } from './App'

test('renders the test console with its devnet configuration', () => {
  const html = renderToStaticMarkup(<App />)

  expect(html).toContain('<h1>Soly Test Console</h1>')
  expect(html).toContain('<dd>Solana devnet</dd>')
  expect(html).toContain('https://api.devnet.solana.com')
  expect(html).toContain('Sample Twitter trends')
  expect(html).toContain('13 of 13 trends')
})
