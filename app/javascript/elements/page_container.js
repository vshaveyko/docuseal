import { target, targetable } from '@github/catalyst/lib/targetable'

// A page image that fails is requested again on its own before the page says
// it could not be loaded: a signed storage URL can refuse the first request
// for a moment and serve the next one. Delays between the attempts, in ms.
const RETRY_DELAYS = [500, 1500, 4000]

export default targetable(class extends HTMLElement {
  static [target.static] = ['placeholder', 'errorTemplate']

  connectedCallback () {
    this.image = this.querySelector('img')
    this.attempt = 0

    this.image.addEventListener('load', this.onLoad)
    this.image.addEventListener('error', this.onError)

    if (this.image.complete && this.image.naturalWidth) {
      this.onLoad()
    } else if (this.image.complete && this.image.getAttribute('src')) {
      this.probe()
    }
  }

  disconnectedCallback () {
    clearTimeout(this.retryTimer)

    this.image?.removeEventListener('load', this.onLoad)
    this.image?.removeEventListener('error', this.onError)
  }

  onLoad = () => {
    clearTimeout(this.retryTimer)

    this.attempt = 0

    this.image.setAttribute('width', this.image.naturalWidth)
    this.image.setAttribute('height', this.image.naturalHeight)

    this.style.aspectRatio = `${this.image.naturalWidth} / ${this.image.naturalHeight}`

    this.removeError()
    this.setLoading(false)
  }

  onError = () => {
    if (!this.errorTemplate) return

    if (this.attempt < RETRY_DELAYS.length) {
      clearTimeout(this.retryTimer)

      this.retryTimer = setTimeout(this.reload, RETRY_DELAYS[this.attempt])
      this.attempt += 1
    } else {
      this.showError()
    }
  }

  // The image settled before this element was upgraded: confirm the failure
  // with a separate request rather than trusting `complete` on a lazy image.
  probe () {
    const probe = new Image()

    probe.addEventListener('error', () => {
      if (!this.image.naturalWidth) this.onError()
    })

    probe.src = this.image.getAttribute('src')
  }

  reload = () => {
    const src = this.image.getAttribute('src')

    this.image.removeAttribute('src')
    this.image.setAttribute('src', src)
  }

  retry = () => {
    this.attempt = 0

    this.removeError()
    this.setLoading(true)
    this.reload()
  }

  // The failed state lives in a <template> until it is needed, so nothing
  // (no paint before the stylesheet, no reader of the page's text) sees
  // "could not be loaded" while the page is still loading.
  showError () {
    if (this.errorElement) return

    this.errorElement = this.errorTemplate.content.firstElementChild.cloneNode(true)
    this.errorElement.querySelector('button')?.addEventListener('click', this.retry)

    this.errorTemplate.after(this.errorElement)

    this.setLoading(false)
  }

  removeError () {
    this.errorElement?.remove()
    this.errorElement = null
  }

  setLoading (loading) {
    this.placeholder?.classList?.toggle('hidden', !loading)

    if (this.hasAttribute('aria-busy')) {
      this.setAttribute('aria-busy', loading ? 'true' : 'false')
    }
  }
})
