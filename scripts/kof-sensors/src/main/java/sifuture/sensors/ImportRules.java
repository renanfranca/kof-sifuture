package sifuture.sensors;

import dev.kof.compiler.Token;
import dev.kof.compiler.TokenType;
import java.util.*;

final class ImportRules {
    static final String WILDCARD = ".*";

    static List<Findings.Finding> findings(String file, Analyzer.Parsed parsed) {
        var found = new ArrayList<Findings.Finding>();
        var project = rootPackage(parsed.unit().packageName());
        var statements = parsed.tokens().stream().filter(token -> token.is(TokenType.IMPORT)).iterator();
        for (var name : parsed.unit().imports()) {
            Token at = statements.next();
            if (name.endsWith(WILDCARD) && rootPackage(name).equals(project)) {
                found.add(new Findings.Finding("wildcard-import", file, name, at.line(), at.column(), null, null));
            }
        }
        return found;
    }

    static String rootPackage(String name) {
        return name.split("\\.", 2)[0];
    }
}
