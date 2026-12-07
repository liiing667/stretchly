class Scheduler {
  constructor (func, delay, reference = null) {
    this.timer = null
    this.delay = delay
    this.func = func
    this.reference = reference
    this.now = null
    this.deadline = null
    this.generation = 0
    this.fired = false
    this.cancelled = false
  }

  get timeLeft () {
    if (this.timer === null || this.deadline === null) {
      return false
    }
    return Math.max(0, this.deadline - Date.now())
  }

  plan (delay = this.delay) {
    this.clearTimer()
    this.generation += 1
    const generation = this.generation
    const nextDelay = Number(delay)
    if (Number.isFinite(nextDelay) && nextDelay >= 0) {
      this.delay = nextDelay
    }

    this.now = Date.now()
    this.deadline = this.now + this.delay
    this.fired = false
    this.cancelled = false

    const callback = () => {
      if (generation !== this.generation || this.cancelled || this.fired) {
        return
      }
      this.fired = true
      this.timer = null
      this.deadline = null
      const func = this.func
      if (typeof func === 'function') {
        func()
      }
    }

    this.timer = setTimeout(callback, this.delay)
  }

  correct () {
    if (this.timer === null || this.fired || this.deadline === null) {
      return
    }
    this.plan(Math.max(0, this.deadline - Date.now()))
  }

  cancel () {
    this.cancelled = true
    this.generation += 1
    this.clearTimer()
    this.timer = null
    this.deadline = null
    this.reference = null
    this.func = null
  }

  clearTimer () {
    if (this.timer !== null) {
      clearTimeout(this.timer)
    }
  }
}

export default Scheduler
