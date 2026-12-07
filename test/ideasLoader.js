import 'chai/register-should'
import IdeasLoader from '../app/utils/ideasLoader'
import Shuffled from '../app/utils/shuffled'

describe('ideasLoader', function () {
  const ideas = new IdeasLoader([
    { data: 'a', enabled: true },
    { data: 'b', enabled: false },
    { data: 'c', enabled: true }
  ])

  it('returns enabled ideas', () => {
    const enabled = new Shuffled(['a', 'c'])
    ideas.ideas().should.be.deep.equal(enabled)
  })

  it('supports idea pack entries and respects their enabled state', () => {
    const loader = new IdeasLoader([
      { data: 'plain', enabled: true },
      { data: 'packed', enabled: false, packId: 'pack-1' },
      { data: 'default-on', packId: 'pack-2' }
    ])
    const loaded = loader.ideas()
    loaded.array.should.deep.equal(['plain', 'default-on'])
  })
})
