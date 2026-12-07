class Shuffled {
  constructor (array) {
    this.array = array.slice(0)
    this.temp = array.slice(0)
    this.lastElement = null
  }

  get randomElement () {
    if (this.temp.length === 0) {
      this.temp = this.array.slice(0)
    }
    const randomIndex = Math.floor(Math.random() * this.temp.length)
    let element = this.temp[randomIndex]
    if (this.temp.length === this.array.length && this.array.length > 1 &&
        element === this.lastElement) {
      const alternativeIndex = (randomIndex + 1) % this.temp.length
      element = this.temp[alternativeIndex]
      this.temp.splice(alternativeIndex, 1)
    } else {
      this.temp.splice(randomIndex, 1)
    }
    this.lastElement = element
    return element
  }
}

export default Shuffled
