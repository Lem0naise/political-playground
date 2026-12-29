import React, { type CSSProperties } from 'react';
import { Candidate } from '@/types/game';
import { DEFAULT_HEAD_OF_GOVERNMENT_TITLE } from '@/lib/officeTitles';

interface CabinetViewProps {
  cabinetAllocations: Record<string, string[]>;
  winningParty: Candidate;
  candidates: Candidate[];
  headOfGovernmentTitle?: string;
}

const CabinetView: React.FC<CabinetViewProps> = ({
  cabinetAllocations,
  winningParty,
  candidates,
  headOfGovernmentTitle,
}) => {
  const leaderTitle = headOfGovernmentTitle?.trim() || DEFAULT_HEAD_OF_GOVERNMENT_TITLE;
  if (!cabinetAllocations || Object.keys(cabinetAllocations).length === 0) return null;

  const getCandidateByParty = (party: string) => candidates.find(c => c.party === party);

  const pmCandidate = winningParty;

  const deputyPMparties = cabinetAllocations['Deputy Prime Minister'] || [];
  const deputyPMParty = deputyPMparties.length > 0 ? deputyPMparties[0] : null;
  const deputyCandidate = deputyPMParty ? getCandidateByParty(deputyPMParty) : null;
  const isSinglePartyCoalition = Object.keys(cabinetAllocations).every(
    pos => cabinetAllocations[pos].every(p => p === winningParty.party)
  );

  let totalPortfolios = 0;
  const portfoliosByParty: Record<string, number> = {};

  Object.keys(cabinetAllocations).forEach(pos => {
    const parties = cabinetAllocations[pos];
    parties.forEach(party => {
      totalPortfolios++;
      portfoliosByParty[party] = (portfoliosByParty[party] || 0) + 1;
    });
  });

  if (totalPortfolios === 0) return null;

  const participantParties = Object.keys(portfoliosByParty)
    .sort((a, b) => portfoliosByParty[b] - portfoliosByParty[a])
    .flatMap(party => {
      const candidate = getCandidateByParty(party);
      if (!candidate) return [];
      return [{
        candidate,
        count: portfoliosByParty[party],
        percentage: (portfoliosByParty[party] / totalPortfolios) * 100,
      }];
    });

  const makeupLabel = participantParties
    .map(party => `${party.candidate.party}: ${party.count} ${party.count === 1 ? 'portfolio' : 'portfolios'}`)
    .join('; ');

  return (
    <div className="cabinet-view">
      <div className="cabinet-view-head">
        <h3 className="cabinet-view-title">Coalition Cabinet</h3>
        <span className="cabinet-view-count">
          {totalPortfolios} {totalPortfolios === 1 ? 'portfolio' : 'portfolios'}
        </span>
      </div>

      <div className={`cabinet-vip-grid${deputyCandidate ? '' : ' is-single'}`}>
        <div
          className="cabinet-vip"
          style={{ '--cabinet-party-colour': pmCandidate.colour } as CSSProperties}
        >
          <span className="cabinet-vip-role">{leaderTitle}</span>
          <span className="cabinet-vip-name">{pmCandidate.name}</span>
          <span className="cabinet-vip-party">{pmCandidate.party}</span>
        </div>

        {deputyCandidate && (
          <div
            className="cabinet-vip"
            style={{ '--cabinet-party-colour': deputyCandidate.colour } as CSSProperties}
          >
            <span className="cabinet-vip-role">Deputy {leaderTitle}</span>
            <span className="cabinet-vip-name">
              {isSinglePartyCoalition || deputyCandidate.id === pmCandidate.id ? deputyCandidate.party : deputyCandidate.name}
            </span>
            {!isSinglePartyCoalition && deputyCandidate.id !== pmCandidate.id && (
              <span className="cabinet-vip-party">{deputyCandidate.party}</span>
            )}
          </div>
        )}
      </div>

      <div className="cabinet-makeup">
        <p className="cabinet-makeup-title">Cabinet makeup</p>
        <div className="cabinet-bar" role="img" aria-label={`Cabinet makeup by party: ${makeupLabel}`}>
          {participantParties.map(party => (
            <div
              key={party.candidate.id}
              className="cabinet-bar-segment"
              style={{
                backgroundColor: party.candidate.colour,
                width: `${party.percentage}%`,
              }}
            />
          ))}
        </div>

        <ul className="cabinet-legend">
          {participantParties.map(party => (
            <li key={party.candidate.id} className="cabinet-legend-item">
              <span className="cabinet-legend-dot" style={{ backgroundColor: party.candidate.colour }} aria-hidden="true" />
              <span className="cabinet-legend-name">{party.candidate.party}</span>
              <span className="cabinet-legend-count">
                {party.count} {party.count === 1 ? 'post' : 'posts'} · {Math.round(party.percentage)}%
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

export default CabinetView;
