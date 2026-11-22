import React from 'react';

export default function PageTitle({title, context, children}) {
  return <header className="today-title">
    <div>{context && <span className="page-context">{context}</span>}<h1>{title}</h1></div>
    {children}
  </header>;
}
