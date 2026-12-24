"""Entry point of the packaged program."""

import sys

if "--mcp-stdio" in sys.argv:
    from ghessesaz_engine.mcp_stdio import main

    main([argument for argument in sys.argv[1:] if argument != "--mcp-stdio"])
else:
    from ghessesaz_engine.__main__ import main

    main()
