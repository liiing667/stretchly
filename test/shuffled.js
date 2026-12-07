import 'chai/register-should'
import Shuffled from '../app/utils/shuffled'

describe('shuffled', function () {
  const shuffledNumbers = new Shuffled([1, 2, 3, 4])

  it('returns random elements without repetition', function () {
    let sum = 0
    for (let i = 1; i < 20000; i++) {
      sum += shuffledNumbers.randomElement
      if (i % 4 === 0) {
        sum.should.equal(10)
        sum = 0
      }
    }
  })

  it('does not repeat the last element when starting a new round', function () {
    const values = ['a', 'b', 'c']
    for (let attempt = 0; attempt < 100; attempt++) {
      const shuffled = new Shuffled(values)
      const sequence = []
      for (let i = 0; i < 7; i++) {
        sequence.push(shuffled.randomElement)
      }
      for (let i = 1; i < sequence.length; i++) {
        sequence[i].should.not.equal(sequence[i - 1])
      }
      new Set(sequence.slice(0, 3)).size.should.equal(3)
      new Set(sequence.slice(3, 6)).size.should.equal(3)
    }
  })

  it('returns the single element when only one is available', function () {
    const shuffled = new Shuffled(['only'])
    shuffled.randomElement.should.equal('only')
    shuffled.randomElement.should.equal('only')
  })
})
